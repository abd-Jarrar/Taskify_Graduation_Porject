import { query } from '../db/pool.js';
import { buildBurndown } from '../domain/dashboardRules.js';
import { todayString } from '../domain/sprintRules.js';
import { resolveUsers } from './identityClient.js';
import { projectAccess } from './issueService.js';
import { mapActivityRows } from './activityService.js';
import { getActiveSprint } from './sprintRead.js';
import { getWorkflow } from './projectClient.js';
import { statusOut } from '../domain/workflowRules.js';

const PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'];

/**
 * One request for the whole dashboard. Counts of status, priority and assignee include subtasks
 * (they are real work); the sprint progress and burndown count top-level issues, like the sprint counts.
 */
export async function getDashboard(user, projectId) {
  await projectAccess(user, projectId);

  const [{ rows: status }, { rows: priority }, { rows: assignee }, { rows: backlog }, sprint, { rows: recent }, workflow] = await Promise.all([
    query('SELECT status AS k, COUNT(*)::int AS n FROM issues WHERE project_id = $1 GROUP BY status', [projectId]),
    query('SELECT priority AS k, COUNT(*)::int AS n FROM issues WHERE project_id = $1 GROUP BY priority', [projectId]),
    query(
      `SELECT assignee_id AS id, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status_category = 'DONE')::int AS done
       FROM issues WHERE project_id = $1 GROUP BY assignee_id ORDER BY total DESC, assignee_id NULLS LAST LIMIT 50`,
      [projectId],
    ),
    query('SELECT COUNT(*)::int AS n FROM issues WHERE project_id = $1 AND sprint_id IS NULL AND parent_id IS NULL', [projectId]),
    getActiveSprint(projectId),
    query('SELECT * FROM activity WHERE project_id = $1 ORDER BY created_at DESC, id DESC LIMIT 10', [projectId]),
    getWorkflow(projectId),
  ]);

  const count = (rows, values) => Object.fromEntries(values.map((v) => [v, rows.find((r) => r.k === v)?.n ?? 0]));
  // One bar per status of the project's workflow, in its order (Done and Cancelled stay separate).
  const byStatus = workflow.statuses.map((s) => ({ status: statusOut(s), count: status.find((r) => r.k === s.key)?.n ?? 0 }));
  const users = await resolveUsers(assignee.map((a) => a.id).filter(Boolean));

  return {
    total: status.reduce((a, r) => a + r.n, 0),
    backlogCount: backlog[0].n,
    byStatus,
    byPriority: count(priority, PRIORITIES),
    byAssignee: assignee.map((a) => ({ user: a.id ? (users.get(a.id) ?? { id: a.id }) : null, total: a.total, done: a.done })),
    sprint,
    burndown: sprint ? await burndownOf(projectId, sprint) : null,
    recent: await mapActivityRows(recent),
  };
}

async function burndownOf(projectId, sprint) {
  // The burndown only cares whether an issue is finished, so it works on categories. Moves logged before
  // custom workflows have no category: there the key (TODO, IN_PROGRESS, DONE) was the category.
  const { rows: issues } = await query(
    'SELECT id, status_category AS status FROM issues WHERE sprint_id = $1 AND parent_id IS NULL', [sprint.id],
  );
  const { rows: moves } = await query(
    `SELECT issue_id, COALESCE(details->>'fromCategory', details->>'from') AS from_status,
            COALESCE(details->>'toCategory', details->>'to') AS to_status, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day
     FROM activity WHERE project_id = $1 AND action = 'STATUS_CHANGED' AND issue_id = ANY($2::uuid[])
     ORDER BY created_at, id`,
    [projectId, issues.map((i) => i.id)],
  );
  return buildBurndown({
    start: sprint.startDate, end: sprint.endDate, today: todayString(),
    issues,
    moves: moves.map((m) => ({ issueId: m.issue_id, from: m.from_status, to: m.to_status, day: m.day })),
  });
}
