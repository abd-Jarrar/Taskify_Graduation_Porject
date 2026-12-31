import { pool, query } from '../db/pool.js';
import { canManageSprints, canView } from '../domain/permissions.js';
import { checkDates, checkExtend } from '../domain/sprintRules.js';
import { clientToday } from '../utils/clientDay.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { logActivity } from './activityLog.js';
import { getMaxSprintDays } from './identityClient.js';
import { projectAccess } from './issueService.js';
import { mapSprint, presentSprint as present, SPRINT_SELECT } from './sprintRead.js';

const sprintNotFound = () => notFound('SPRINT_NOT_FOUND', 'Sprint not found');

async function inTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Anyone who can see the project may read sprints; only its Manager may change them. */
async function managerOf(user, projectId) {
  const { access } = await projectAccess(user, projectId);
  if (!canManageSprints(access)) throw forbidden('FORBIDDEN', 'Only a project Manager can manage sprints');
}

async function loadSprint(db, projectId, sprintId, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT *, to_char(start_date, 'YYYY-MM-DD') AS start_date_s, to_char(end_date, 'YYYY-MM-DD') AS end_date_s
     FROM sprints WHERE id = $1 AND project_id = $2 ${lock ? 'FOR UPDATE' : ''}`,
    [sprintId, projectId],
  );
  if (!rows[0]) throw sprintNotFound();
  // Rules compare date strings, so expose them under the usual names.
  return { ...rows[0], start_date: rows[0].start_date_s, end_date: rows[0].end_date_s };
}

// ------------------------------------------------------------------ read

export async function listSprints(user, projectId) {
  const { access } = await projectAccess(user, projectId);
  const today = clientToday();
  const { rows } = await query(
    `${SPRINT_SELECT} WHERE s.project_id = $1
     ORDER BY CASE s.status WHEN 'ACTIVE' THEN 0 WHEN 'PLANNED' THEN 1 ELSE 2 END,
              s.start_date ASC, s.created_at ASC`,
    [projectId],
  );
  const all = rows.map((r) => mapSprint(r, today));
  // Past sprints: newest first.
  const open = all.filter((s) => s.status !== 'COMPLETED');
  const past = all.filter((s) => s.status === 'COMPLETED').sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1));
  return { data: [...open, ...past], permissions: { canManage: canManageSprints(access) && canView(access) } };
}

// ------------------------------------------------------------------ create / edit / delete

export async function createSprint(user, projectId, body) {
  await managerOf(user, projectId);
  const problem = checkDates(body.startDate, body.endDate, await getMaxSprintDays());
  if (problem) throw badRequest('INVALID_DATES', problem);
  const id = await inTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO sprints (project_id, name, goal, start_date, end_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [projectId, body.name, body.goal ?? '', body.startDate, body.endDate, user.id],
    );
    await logActivity(client, {
      projectId, actorId: user.id, action: 'SPRINT_CREATED', sprint: { id: rows[0].id, name: body.name },
      details: { startDate: body.startDate, endDate: body.endDate },
    });
    return rows[0].id;
  });
  return present(projectId, id);
}

export async function updateSprint(user, projectId, sprintId, body) {
  await managerOf(user, projectId);
  const sprint = await loadSprint(pool, projectId, sprintId);
  if (sprint.status === 'COMPLETED') throw conflict('SPRINT_COMPLETED', 'A completed sprint is read-only');
  const touchesDates = body.startDate !== undefined || body.endDate !== undefined;
  if (touchesDates && sprint.status !== 'PLANNED') {
    throw conflict('SPRINT_DATES_LOCKED', 'The dates of an active sprint change only by extending it');
  }
  const start = body.startDate ?? sprint.start_date;
  const end = body.endDate ?? sprint.end_date;
  // Unchanged dates are not checked again: a sprint planned before the limit was lowered can still be renamed.
  if (start !== sprint.start_date || end !== sprint.end_date) {
    const problem = checkDates(start, end, await getMaxSprintDays());
    if (problem) throw badRequest('INVALID_DATES', problem);
  }
  const name = body.name ?? sprint.name;
  await inTransaction(async (client) => {
    await client.query(
      'UPDATE sprints SET name = $1, goal = $2, start_date = $3, end_date = $4 WHERE id = $5',
      [name, body.goal ?? sprint.goal, start, end, sprint.id],
    );
    await logActivity(client, {
      projectId, actorId: user.id, action: 'SPRINT_UPDATED', sprint: { id: sprint.id, name },
      details: { fields: Object.keys(body), ...(name !== sprint.name ? { previousName: sprint.name } : {}) },
    });
  });
  return present(projectId, sprint.id);
}

export async function deleteSprint(user, projectId, sprintId) {
  await managerOf(user, projectId);
  const sprint = await loadSprint(pool, projectId, sprintId);
  if (sprint.status !== 'PLANNED') throw conflict('SPRINT_NOT_PLANNED', 'Only a planned sprint can be deleted');
  // Its issues go back to the backlog through ON DELETE SET NULL.
  await inTransaction(async (client) => {
    await client.query('DELETE FROM sprints WHERE id = $1', [sprint.id]);
    await logActivity(client, { projectId, actorId: user.id, action: 'SPRINT_DELETED', sprint: { id: sprint.id, name: sprint.name } });
  });
}

// ------------------------------------------------------------------ lifecycle

export async function startSprint(user, projectId, sprintId) {
  await managerOf(user, projectId);
  try {
    await inTransaction(async (client) => {
      const sprint = await loadSprint(client, projectId, sprintId, { lock: true });
      if (sprint.status !== 'PLANNED') throw conflict('SPRINT_NOT_PLANNED', 'Only a planned sprint can be started');
      const { rows: active } = await client.query("SELECT 1 FROM sprints WHERE project_id = $1 AND status = 'ACTIVE'", [projectId]);
      if (active.length) throw conflict('SPRINT_ALREADY_ACTIVE', 'Another sprint is already active. Complete it first');
      const { rows: n } = await client.query('SELECT COUNT(*)::int AS n FROM issues WHERE sprint_id = $1 AND parent_id IS NULL', [sprint.id]);
      if (n[0].n === 0) throw badRequest('SPRINT_EMPTY', 'Add at least one issue before starting the sprint');
      await client.query("UPDATE sprints SET status = 'ACTIVE', started_at = now() WHERE id = $1", [sprint.id]);
      await logActivity(client, {
        projectId, actorId: user.id, action: 'SPRINT_STARTED', sprint: { id: sprint.id, name: sprint.name }, details: { issues: n[0].n },
      });
    });
  } catch (err) {
    // Two Managers pressing "Start" at once: the unique index lets only one win.
    if (err?.code === '23505') throw conflict('SPRINT_ALREADY_ACTIVE', 'Another sprint is already active. Complete it first');
    throw err;
  }
  return present(projectId, sprintId);
}

/**
 * Not-Done issues of the sprint (and their subtasks) go back to the backlog and lose their assignee;
 * Done issues stay linked as history; the counts are saved. One transaction.
 */
export async function completeSprint(user, projectId, sprintId) {
  await managerOf(user, projectId);
  await inTransaction(async (client) => {
    const sprint = await loadSprint(client, projectId, sprintId, { lock: true });
    if (sprint.status !== 'ACTIVE') throw conflict('SPRINT_NOT_ACTIVE', 'Only an active sprint can be completed');
    const { rows: parents } = await client.query(
      'SELECT id, status_category FROM issues WHERE sprint_id = $1 AND parent_id IS NULL', [sprint.id],
    );
    const unfinishedIds = parents.filter((p) => p.status_category !== 'DONE').map((p) => p.id);
    if (unfinishedIds.length) {
      const { rows: returned } = await client.query(
        `UPDATE issues
         SET sprint_id = NULL, updated_at = now(),
             assignee_id = CASE WHEN status_category <> 'DONE' THEN NULL ELSE assignee_id END
         WHERE sprint_id = $1 AND (id = ANY($2::uuid[]) OR parent_id = ANY($2::uuid[]))
         RETURNING id, key`,
        [sprint.id, unfinishedIds],
      );
      for (const r of returned.filter((x) => unfinishedIds.includes(x.id))) {
        await logActivity(client, {
          projectId, actorId: user.id, action: 'ISSUE_SPRINT_CHANGED', issue: r,
          sprint: { id: sprint.id, name: sprint.name }, details: { from: sprint.name, to: null, reason: 'SPRINT_COMPLETED' },
        });
      }
    }
    await logActivity(client, {
      projectId, actorId: user.id, action: 'SPRINT_COMPLETED', sprint: { id: sprint.id, name: sprint.name },
      details: { done: parents.length - unfinishedIds.length, unfinished: unfinishedIds.length },
    });
    await client.query(
      "UPDATE sprints SET status = 'COMPLETED', completed_at = now(), completed_count = $2, unfinished_count = $3 WHERE id = $1",
      [sprint.id, parents.length - unfinishedIds.length, unfinishedIds.length],
    );
  });
  return present(projectId, sprintId);
}

export async function extendSprint(user, projectId, sprintId, { endDate, reason }) {
  await managerOf(user, projectId);
  await inTransaction(async (client) => {
    const sprint = await loadSprint(client, projectId, sprintId, { lock: true });
    const problem = checkExtend(sprint, endDate, clientToday());
    if (problem) throw badRequest(problem.code, problem.message);
    await client.query('UPDATE sprints SET end_date = $1, extended_count = extended_count + 1 WHERE id = $2', [endDate, sprint.id]);
    await client.query(
      'INSERT INTO sprint_extensions (sprint_id, from_date, to_date, reason, by_user_id) VALUES ($1, $2, $3, $4, $5)',
      [sprint.id, sprint.end_date, endDate, reason ?? '', user.id],
    );
    await logActivity(client, {
      projectId, actorId: user.id, action: 'SPRINT_EXTENDED', sprint: { id: sprint.id, name: sprint.name },
      details: { from: sprint.end_date, to: endDate, reason: reason ?? '' },
    });
  });
  return present(projectId, sprintId);
}

// ------------------------------------------------------------------ planning: move issues

/** Moves top-level issues (with their subtasks) into a sprint, or back to the backlog when sprintId is null. */
export async function moveIssues(user, projectId, { issueKeys, sprintId }) {
  await managerOf(user, projectId);
  const keys = [...new Set(issueKeys)];
  return inTransaction(async (client) => {
    let target = null;
    if (sprintId) {
      target = await loadSprint(client, projectId, sprintId, { lock: true });
      if (target.status === 'COMPLETED') throw conflict('SPRINT_COMPLETED', 'A completed sprint is read-only');
    }
    const { rows } = await client.query(
      `SELECT i.id, i.key, i.parent_id, i.sprint_id, s.status AS sprint_status, s.name AS sprint_name
       FROM issues i LEFT JOIN sprints s ON s.id = i.sprint_id
       WHERE i.project_id = $1 AND i.key = ANY($2::text[])`,
      [projectId, keys],
    );
    if (rows.length !== keys.length) throw notFound('ISSUE_NOT_FOUND', 'One of the issues was not found in this project');
    if (rows.some((r) => r.parent_id)) throw badRequest('SUBTASK_CANNOT_MOVE', 'Subtasks follow their parent; move the parent issue');
    if (rows.some((r) => r.sprint_status === 'COMPLETED')) {
      throw badRequest('ISSUE_IN_COMPLETED_SPRINT', 'An issue finished in a completed sprint stays there as history');
    }
    const ids = rows.map((r) => r.id);
    for (const r of rows.filter((x) => (x.sprint_id ?? null) !== (sprintId ?? null))) {
      await logActivity(client, {
        projectId, actorId: user.id, action: 'ISSUE_SPRINT_CHANGED', issue: r, sprint: target ? { id: target.id, name: target.name } : null,
        details: { from: r.sprint_name ?? null, to: target?.name ?? null },
      });
    }
    await client.query(
      'UPDATE issues SET sprint_id = $1, updated_at = now() WHERE id = ANY($2::uuid[]) OR parent_id = ANY($2::uuid[])',
      [sprintId ?? null, ids],
    );
    return { moved: ids.length };
  });
}

export { AppError };
