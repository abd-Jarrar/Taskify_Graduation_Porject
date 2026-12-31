import { query } from '../db/pool.js';
import { issuesCsv, peopleCsv } from '../domain/csv.js';
import { priorityScore } from '../domain/priorityScore.js';
import { buildReport, MAX_REPORT_ROWS, onTime } from '../domain/reportRules.js';
import { clientToday } from '../utils/clientDay.js';
import { analyseWorkload, leastLoaded, OVERLOAD, suggestAssignments } from '../domain/workloadRules.js';
import { findStatus } from '../domain/workflowRules.js';
import { badRequest } from '../utils/errors.js';
import { resolveUsers } from './identityClient.js';
import { projectAccess } from './issueService.js';
import { getIssueTypes, getMembers, getWorkflow } from './projectClient.js';

/** Open work per person now, who has too much, and who should take what. Rules: domain/workloadRules.js. */
export async function getWorkload(user, projectId) {
  await projectAccess(user, projectId);
  const [members, { rows }] = await Promise.all([
    getMembers(projectId),
    query(
      `SELECT id, key, title, priority, due_date, status_category, assignee_id
       FROM issues WHERE project_id = $1 AND status_category <> 'DONE' ORDER BY number`,
      [projectId],
    ),
  ]);
  const today = clientToday();
  const users = await resolveUsers(members.map((m) => m.userId));
  const issues = rows.map((r) => ({
    id: r.id, key: r.key, title: r.title, priority: r.priority, dueDate: r.due_date,
    statusCategory: r.status_category, assigneeId: r.assignee_id,
  }));
  const { average, people, unassigned } = analyseWorkload(
    members.map((m) => ({ ...m, active: users.get(m.userId)?.isActive !== false })), issues, today,
  );
  const person = (id) => (id ? (users.get(id) ?? { id }) : null);
  return {
    today,
    average,
    limits: OVERLOAD,
    people: people.map(({ userId, active, ...p }) => ({ user: person(userId), ...p })),
    unassigned,
    suggestedAssignee: person(leastLoaded(people)),
    suggestions: suggestAssignments(people, issues, today).map((s) => ({
      kind: s.kind,
      issue: { key: s.issue.key, title: s.issue.title, priority: s.issue.priority, dueDate: s.issue.dueDate, score: priorityScore(s.issue, today) },
      from: person(s.from),
      to: person(s.to),
    })),
  };
}

const DAY_OF = (column) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;

/** Issues and subtasks created or finished in the range, plus everyone's open work now. */
async function reportData(projectId, { from, to }) {
  const between = (column) =>
    `(${column} >= $2::date::timestamp AT TIME ZONE 'UTC' AND ${column} < ($3::date + 1)::timestamp AT TIME ZONE 'UTC')`;
  const [{ rows }, { rows: open }] = await Promise.all([
    query(
      `SELECT i.*, p.key AS parent_key, ${DAY_OF('i.created_at')} AS created_day, ${DAY_OF('i.completed_at')} AS completed_day,
              round((extract(epoch FROM i.completed_at - i.created_at) / 86400)::numeric, 1)::float AS days
       FROM issues i LEFT JOIN issues p ON p.id = i.parent_id
       WHERE i.project_id = $1 AND (${between('i.created_at')} OR ${between('i.completed_at')})
       ORDER BY i.number LIMIT ${MAX_REPORT_ROWS + 1}`,
      [projectId, from, to],
    ),
    query(
      `SELECT assignee_id AS "assigneeId", COUNT(*)::int AS open, COUNT(*) FILTER (WHERE due_date < $2::date)::int AS overdue
       FROM issues WHERE project_id = $1 AND status_category <> 'DONE' GROUP BY assignee_id`,
      [projectId, clientToday()],
    ),
  ]);
  // Never a silently shortened report.
  if (rows.length > MAX_REPORT_ROWS) {
    throw badRequest('REPORT_TOO_LARGE', `More than ${MAX_REPORT_ROWS} issues in this range; choose a shorter one`);
  }
  const issues = rows.map((r) => ({
    ...r, createdDay: r.created_day, completedDay: r.completed_day, dueDate: r.due_date, assigneeId: r.assignee_id,
  }));
  return { issues, report: buildReport(issues, open, { from, to }) };
}

export async function getReport(user, projectId, { from, to }) {
  await projectAccess(user, projectId);
  const { report } = await reportData(projectId, { from, to });
  const users = await resolveUsers(report.people.map((p) => p.assigneeId));
  return {
    from,
    to,
    ...report,
    people: report.people.map(({ assigneeId, ...p }) => ({ user: assigneeId ? (users.get(assigneeId) ?? { id: assigneeId }) : null, ...p })),
  };
}

/** The same numbers as getReport as a CSV file. @returns {{ filename, csv }} */
export async function getReportCsv(user, projectId, { from, to, content, lang }) {
  const { projectKey } = await projectAccess(user, projectId);
  const { issues, report } = await reportData(projectId, { from, to });
  const filename = `${projectKey}-${content}-${from}-${to}.csv`;
  const nameIn = (users) => (id) => (id ? (users.get(id)?.name ?? id) : null);

  if (content === 'people') {
    const name = nameIn(await resolveUsers(report.people.map((p) => p.assigneeId)));
    return { filename, csv: peopleCsv(report.people.map((p) => ({ ...p, name: name(p.assigneeId) })), lang) };
  }
  const [types, workflow, users] = await Promise.all([
    getIssueTypes(projectId), getWorkflow(projectId), resolveUsers(issues.flatMap((i) => [i.assignee_id, i.reporter_id])),
  ]);
  const name = nameIn(users);
  const rows = issues.map((i) => ({
    key: i.key, title: i.title, parentKey: i.parent_key, type: types.find((x) => x.id === i.type_id)?.name ?? '',
    priority: i.priority, status: findStatus(workflow, i.status)?.name ?? i.status,
    assignee: name(i.assignee_id), reporter: name(i.reporter_id),
    dueDate: i.dueDate, createdDay: i.createdDay, completedDay: i.completedDay, onTime: onTime(i), days: i.days,
  }));
  return { filename, csv: issuesCsv(rows, lang) };
}
