import { pool, query } from '../db/pool.js';
import { BOARD_COLUMN_LIMIT, boardOrderBy, buildListFilter, buildOrderBy } from '../domain/issueQuery.js';
import { canTransition, findStatus, nextStatuses, startStatus, statusOut } from '../domain/workflowRules.js';
import {
  assertCanBeParent,
  assertStandaloneType,
  assertTypeChangeAllowed,
  defaultType,
  formatKey,
  progressOf,
  subtaskType,
  unfinishedCount,
} from '../domain/issueRules.js';
import {
  accessOf,
  canAssign,
  canChangeStatus,
  canCreateIssue,
  canDeleteIssue,
  canEditIssue,
  canView,
  permissionsFor,
} from '../domain/permissions.js';
import { publish } from '../events/publisher.js';
import { diffIssue, logActivity } from './activityLog.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { resolveUsers } from './identityClient.js';
import { logReopened, releaseReopened } from './reopened.js';
import { getIssueTypes, getMembership, getWorkflow } from './projectClient.js';
import { getActiveSprint } from './sprintRead.js';
import { clientToday } from '../utils/clientDay.js';
import { priorityScore, scoreSql } from '../domain/priorityScore.js';
import { MY_TASKS_LIMIT, myTasksFilter, myTasksOrderBy } from '../domain/myTasks.js';

const CALENDAR_LIMIT = 500;

const projectNotFound = () => notFound('PROJECT_NOT_FOUND', 'Project not found');
const issueNotFound = () => notFound('ISSUE_NOT_FOUND', 'Issue not found');

// ------------------------------------------------------------------ access

/** The caller's access to a project, or 404 when they may not even know it exists. */
export async function projectAccess(user, projectId) {
  const membership = await getMembership(projectId, user.id);
  const access = accessOf(user, membership);
  if (!canView(access)) throw projectNotFound();
  return { access, projectKey: membership.projectKey };
}

/** Loads an issue by key plus the caller's access to its project. Anyone who may not see it gets 404. */
export async function loadWithAccess(user, key) {
  const { rows } = await query('SELECT * FROM issues WHERE key = $1', [key]);
  const row = rows[0];
  if (!row) throw issueNotFound();
  try {
    const { access } = await projectAccess(user, row.project_id);
    return { row, access };
  } catch (err) {
    if (err instanceof AppError && err.code === 'PROJECT_NOT_FOUND') throw issueNotFound();
    throw err;
  }
}

/** Only a Manager may set an assignee, and the assignee must be a project member with an active account (checked fresh). */
async function resolveAssignee(access, projectId, assigneeId) {
  if (assigneeId == null) return null;
  if (!canAssign(access)) throw forbidden('FORBIDDEN', 'Only a project Manager can assign issues');
  const m = await getMembership(projectId, assigneeId, { fresh: true });
  if (!m.isMember) throw badRequest('ASSIGNEE_NOT_MEMBER', 'The assignee must be a member of the project');
  const assignee = (await resolveUsers([assigneeId], { fresh: true })).get(assigneeId);
  if (assignee.unavailable) throw new AppError(503, 'IDENTITY_UNAVAILABLE', 'The assignee cannot be checked right now, try again');
  if (!assignee.isActive) throw badRequest('ASSIGNEE_INACTIVE', 'The assignee account is deactivated or deleted');
  return assigneeId;
}

// ------------------------------------------------------------------ mapping

const typeOut = (t, id) => (t ? { id: t.id, name: t.name, icon: t.icon, color: t.color, category: t.category } : { id });

function mapIssue(r, { users, types }, { description = false } = {}) {
  const out = {
    id: r.id,
    key: r.key,
    projectId: r.project_id,
    title: r.title,
    type: typeOut(types.find((t) => t.id === r.type_id), r.type_id),
    priority: r.priority,
    status: r.status,
    statusCategory: r.status_category,
    assignee: r.assignee_id ? (users.get(r.assignee_id) ?? { id: r.assignee_id }) : null,
    reporter: users.get(r.reporter_id) ?? { id: r.reporter_id },
    parentKey: r.parent_key ?? null,
    sprintId: r.sprint_id ?? null,
    dueDate: r.due_date ?? null,
    score: priorityScore({ priority: r.priority, dueDate: r.due_date, done: r.status_category === 'DONE' }, clientToday()), // null when finished
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at ?? null,
  };
  if (description) out.description = r.description;
  if (r.subtask_total != null) out.subtasks = { total: r.subtask_total, done: r.subtask_done };
  return out;
}

// ------------------------------------------------------------------ create

async function insertIssue(client, f) {
  // The counter row is locked until COMMIT, so concurrent creations queue up and numbers never repeat.
  const { rows: c } = await client.query(
    `INSERT INTO issue_counters (project_id, last_number) VALUES ($1, 1)
     ON CONFLICT (project_id) DO UPDATE SET last_number = issue_counters.last_number + 1
     RETURNING last_number`,
    [f.projectId],
  );
  const number = c[0].last_number;
  const { rows } = await client.query(
    `INSERT INTO issues (project_id, project_key, number, key, type_id, title, description, priority, status,
                         status_category, assignee_id, reporter_id, parent_id, sprint_id, due_date, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::varchar, $11, $12, $13, $14, $15,
             CASE WHEN $10::varchar = 'DONE' THEN now() END) RETURNING *`,
    [
      f.projectId, f.projectKey, number, formatKey(f.projectKey, number), f.typeId, f.title, f.description,
      f.priority, f.status.key, f.status.category, f.assigneeId, f.reporterId, f.parentId ?? null, f.sprintId ?? null,
      f.dueDate ?? null,
    ],
  );
  return rows[0];
}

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

const announceAssigned = (row, assigneeId, by, db) =>
  assigneeId && assigneeId !== by
    ? publish('issue.assigned', { issueKey: row.key, projectId: row.project_id, assigneeId, assignedBy: by }, db)
    : undefined;

export async function createIssue(user, projectId, body) {
  const { access, projectKey } = await projectAccess(user, projectId);
  if (!canCreateIssue(access)) throw forbidden('FORBIDDEN', 'Your role in this project does not allow creating issues');

  const [types, workflow] = await Promise.all([getIssueTypes(projectId), getWorkflow(projectId, { fresh: true })]);
  const type = body.typeId ? assertStandaloneType(types, body.typeId) : defaultType(types);
  const status = initialStatus(access, workflow, body.status);
  const assigneeId = await resolveAssignee(access, projectId, body.assigneeId);

  const row = await inTransaction(async (client) => {
    const created = await insertIssue(client, {
      projectId, projectKey, typeId: type.id, title: body.title, description: body.description,
      priority: body.priority, status, assigneeId, reporterId: user.id, dueDate: body.dueDate,
    });
    await announceAssigned(created, assigneeId, user.id, client);
    await logActivity(client, {
      projectId, actorId: user.id, action: 'ISSUE_CREATED', issue: created,
      details: { title: created.title, ...(assigneeId ? { assigneeId } : {}) },
    });
    return created;
  });
  return buildDetail(user, row, access);
}

/**
 * New issues start in the workflow's start status. A Manager (who may skip steps) can create one
 * directly in another status of the workflow; others only in the start status.
 */
function initialStatus(access, workflow, requested) {
  const start = startStatus(workflow);
  if (!requested || requested === start.key) return start;
  const status = findStatus(workflow, requested);
  if (!status) throw badRequest('UNKNOWN_STATUS', `"${requested}" is not a status of this project`);
  if (access.role !== 'MANAGER') {
    throw forbidden('FORBIDDEN', `New issues start in "${start.name}"; only a Manager can create one in another status`);
  }
  return status;
}

/** A new subtask joins its parent's sprint, unless that sprint is already completed (history stays untouched). */
async function inheritableSprint(client, parent) {
  if (!parent.sprint_id) return null;
  const { rows } = await client.query('SELECT status FROM sprints WHERE id = $1', [parent.sprint_id]);
  return rows[0] && rows[0].status !== 'COMPLETED' ? parent.sprint_id : null;
}

export async function createSubtask(user, parentKey, body) {
  const { row: parent, access } = await loadWithAccess(user, parentKey);
  if (!canCreateIssue(access)) throw forbidden('FORBIDDEN', 'Your role in this project does not allow creating subtasks');

  const [types, workflow] = await Promise.all([getIssueTypes(parent.project_id), getWorkflow(parent.project_id, { fresh: true })]);
  assertCanBeParent(parent, types);
  const assigneeId = await resolveAssignee(access, parent.project_id, body.assigneeId);

  const row = await inTransaction(async (client) => {
    const created = await insertIssue(client, {
      projectId: parent.project_id, projectKey: parent.project_key, typeId: subtaskType(types).id,
      title: body.title, description: body.description, priority: body.priority, status: startStatus(workflow),
      assigneeId, reporterId: user.id, parentId: parent.id, dueDate: body.dueDate,
      sprintId: await inheritableSprint(client, parent),
    });
    await announceAssigned(created, assigneeId, user.id, client);
    await logActivity(client, {
      projectId: parent.project_id, actorId: user.id, action: 'ISSUE_CREATED', issue: created,
      details: { title: created.title, parentKey: parent.key, ...(assigneeId ? { assigneeId } : {}) },
    });
    return created;
  });
  return buildDetail(user, row, access);
}

// ------------------------------------------------------------------ read

export async function listIssues(user, projectId, q) {
  await projectAccess(user, projectId);
  const { whereSql, params } = buildListFilter({
    projectId,
    userId: user.id,
    filters: {
      status: q.status, statusCategory: q.statusCategory, priority: q.priority, typeIds: q.typeId, assignee: q.assignee,
      search: q.search, includeSubtasks: q.includeSubtasks, sprint: q.sprint,
      due: q.due, today: clientToday(),
    },
  });
  const workflow = q.status?.length || q.sort === 'status' ? await getWorkflow(projectId) : null;
  const unknown = (q.status ?? []).filter((key) => !findStatus(workflow, key));
  if (unknown.length) throw badRequest('UNKNOWN_STATUS', `Not a status of this project: ${unknown.join(', ')}`);
  // Sorting by status follows the workflow: by category first, then the order of the statuses on the map.
  const statusOrder = q.sort === 'status' ? workflow.statuses.map((s) => s.key) : null;

  // Parameters only the ORDER BY needs; they come after LIMIT and OFFSET.
  const orderParams = [];
  const addOrderParam = (value) => `$${params.length + 2 + orderParams.push(value)}`;
  const orderBy = buildOrderBy(
    q.sort, q.order,
    statusOrder ? `${addOrderParam(statusOrder)}::text[]` : null,
    ['score', 'backlog'].includes(q.sort) ? addOrderParam(clientToday()) : null,
  );

  const { rows: c } = await query(`SELECT COUNT(*)::int AS total FROM issues i WHERE ${whereSql}`, params);
  const { rows } = await query(
    `SELECT i.*, p.key AS parent_key,
            (SELECT COUNT(*)::int FROM issues s WHERE s.parent_id = i.id) AS subtask_total,
            (SELECT COUNT(*)::int FROM issues s WHERE s.parent_id = i.id AND s.status_category = 'DONE') AS subtask_done
     FROM issues i LEFT JOIN issues p ON p.id = i.parent_id
     WHERE ${whereSql}
     ORDER BY ${orderBy}
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize, ...orderParams],
  );

  const [types, users] = await Promise.all([
    getIssueTypes(projectId),
    resolveUsers(rows.flatMap((r) => [r.assignee_id, r.reporter_id])),
  ]);
  return {
    data: rows.map((r) => mapIssue(r, { users, types })),
    pagination: { page: q.page, pageSize: q.pageSize, total: c[0].total, totalPages: Math.ceil(c[0].total / q.pageSize) },
  };
}

/**
 * The project calendar: issues and subtasks whose due date is in the range, by day and then by smart priority.
 * Answer: { data, total, limit }   total > data.length when there are more than CALENDAR_LIMIT
 */
export async function getCalendar(user, projectId, q) {
  await projectAccess(user, projectId);
  const { whereSql, params } = buildListFilter({
    projectId,
    userId: user.id,
    filters: {
      priority: q.priority, typeIds: q.typeId, assignee: q.assignee, includeSubtasks: true,
      statusCategory: q.openOnly ? ['TODO', 'IN_PROGRESS'] : undefined, dueFrom: q.from, dueTo: q.to,
    },
  });
  const { rows: c } = await query(`SELECT COUNT(*)::int AS total FROM issues i WHERE ${whereSql}`, params);
  const { rows } = await query(
    `SELECT i.*, p.key AS parent_key FROM issues i LEFT JOIN issues p ON p.id = i.parent_id
     WHERE ${whereSql}
     ORDER BY i.due_date, ${scoreSql(`$${params.length + 1}`)} DESC, i.number
     LIMIT ${CALENDAR_LIMIT}`,
    [...params, clientToday()],
  );
  const [types, users] = await Promise.all([
    getIssueTypes(projectId), resolveUsers(rows.flatMap((r) => [r.assignee_id, r.reporter_id])),
  ]);
  return { data: rows.map((r) => mapIssue(r, { users, types })), total: c[0].total, limit: CALENDAR_LIMIT };
}

/**
 * "My tasks": the caller's open issues and subtasks in every project they belong to, most urgent first
 * (order in domain/myTasks.js), at most MY_TASKS_LIMIT. Each one carries its project key and its status
 * name and colour, because the page mixes projects with different workflows.
 * Removing a member unassigns their open work through an event, so for the moment in between the
 * membership is checked here as well and other projects are left out.
 * Answer: { data, total, limit, today, projects, incomplete }
 *   projects    every project with open work of the caller, whatever the filter: [{ id, key, count }]
 *   incomplete  true when a project could not be read right now and its tasks are missing
 */
export async function listMyTasks(user, q) {
  const { rows: mine } = await query(
    `SELECT project_id AS id, MAX(project_key) AS key, COUNT(*)::int AS count
     FROM issues i WHERE ${myTasksFilter({ userId: user.id }).whereSql} GROUP BY project_id ORDER BY key`,
    [user.id],
  );
  const failures = [];
  const context = new Map(); // project id -> { types, workflow }
  await Promise.all(mine.map(async ({ id }) => {
    try {
      const { isMember } = await getMembership(id, user.id);
      if (!isMember) return;
      const [types, workflow] = await Promise.all([getIssueTypes(id), getWorkflow(id)]);
      context.set(id, { types, workflow });
    } catch (err) {
      if (!(err instanceof AppError && err.status === 404)) failures.push(err);
    }
  }));
  // One project that fails must not hide the others, but when none can be read it is an error.
  if (failures.length && !context.size) throw failures[0];

  const { whereSql, params } = myTasksFilter({ userId: user.id, projectIds: [...context.keys()], ...q });
  const { rows: c } = await query(`SELECT COUNT(*)::int AS total FROM issues i WHERE ${whereSql}`, params);
  const { rows } = await query(
    `SELECT i.*, p.key AS parent_key, p.title AS parent_title,
            (SELECT COUNT(*)::int FROM issues s WHERE s.parent_id = i.id) AS subtask_total,
            (SELECT COUNT(*)::int FROM issues s WHERE s.parent_id = i.id AND s.status_category = 'DONE') AS subtask_done
     FROM issues i LEFT JOIN issues p ON p.id = i.parent_id
     WHERE ${whereSql}
     ORDER BY ${myTasksOrderBy(`$${params.length + 1}`)}
     LIMIT $${params.length + 2}`,
    [...params, clientToday(), MY_TASKS_LIMIT],
  );
  const users = await resolveUsers(rows.flatMap((r) => [r.assignee_id, r.reporter_id]));

  return {
    data: rows.map((r) => {
      const { types, workflow } = context.get(r.project_id);
      return {
        ...mapIssue(r, { users, types }),
        projectKey: r.project_key,
        parentTitle: r.parent_title ?? null,
        statusInfo: statusOut(findStatus(workflow, r.status)) ?? { key: r.status, name: r.status, color: null, category: r.status_category },
      };
    }),
    total: c[0].total,
    limit: MY_TASKS_LIMIT,
    today: clientToday(),
    projects: mine.filter((p) => context.has(p.id)),
    incomplete: failures.length > 0,
  };
}

/**
 * The Kanban board: one column per status of the project's workflow, in its order, each with its total
 * and at most BOARD_COLUMN_LIMIT cards. Same filters as the list, except status (the columns are the status).
 * Moving a card is the existing status change (PATCH /issues/:key/status), so the same rules apply.
 * Answer: { sprint, columns: [{ status: { key, name, color, category }, total, issues }], limit }
 */
export async function getBoard(user, projectId, q) {
  await projectAccess(user, projectId);
  const workflow = await getWorkflow(projectId);
  // With sprints the board shows only the active sprint; without one it is empty (the client explains why).
  const sprint = await getActiveSprint(projectId);
  if (!sprint) {
    return {
      sprint: null,
      columns: workflow.statuses.map((s) => ({ status: statusOut(s), total: 0, issues: [] })),
      limit: BOARD_COLUMN_LIMIT,
    };
  }
  const { whereSql, params } = buildListFilter({
    projectId,
    userId: user.id,
    filters: { priority: q.priority, typeIds: q.typeId, assignee: q.assignee, search: q.search, includeSubtasks: q.includeSubtasks, sprint: sprint.id },
  });

  const counts = await query(`SELECT i.status, COUNT(*)::int AS n FROM issues i WHERE ${whereSql} GROUP BY i.status`, params);
  const total = Object.fromEntries(counts.rows.map((r) => [r.status, r.n]));

  const perColumn = await Promise.all(
    workflow.statuses.map((status) =>
      query(
        `SELECT i.*, p.key AS parent_key,
                (SELECT COUNT(*)::int FROM issues s WHERE s.parent_id = i.id) AS subtask_total,
                (SELECT COUNT(*)::int FROM issues s WHERE s.parent_id = i.id AND s.status_category = 'DONE') AS subtask_done
         FROM issues i LEFT JOIN issues p ON p.id = i.parent_id
         WHERE ${whereSql} AND i.status = $${params.length + 1}
         ORDER BY ${boardOrderBy(status.category)}
         LIMIT $${params.length + 2}`,
        [...params, status.key, BOARD_COLUMN_LIMIT],
      ),
    ),
  );

  const allRows = perColumn.flatMap((r) => r.rows);
  const [types, users] = await Promise.all([
    getIssueTypes(projectId),
    resolveUsers(allRows.flatMap((r) => [r.assignee_id, r.reporter_id])),
  ]);
  const columns = workflow.statuses.map((status, i) => ({
    status: statusOut(status),
    total: total[status.key] ?? 0,
    issues: perColumn[i].rows.map((r) => mapIssue(r, { users, types })),
  }));
  return { sprint, columns, limit: BOARD_COLUMN_LIMIT };
}

async function buildDetail(user, row, access) {
  const [types, workflow, { rows: children }, parentRes, commentRes] = await Promise.all([
    getIssueTypes(row.project_id),
    getWorkflow(row.project_id),
    query('SELECT * FROM issues WHERE parent_id = $1 ORDER BY number', [row.id]),
    row.parent_id ? query('SELECT key, title, status FROM issues WHERE id = $1', [row.parent_id]) : { rows: [] },
    query('SELECT COUNT(*)::int AS n FROM comments WHERE issue_id = $1', [row.id]),
  ]);
  const users = await resolveUsers([row.assignee_id, row.reporter_id, ...children.map((c) => c.assignee_id)]);
  const ctx = { users, types };
  const parent = parentRes.rows[0];
  const permissions = permissionsFor(access, row, user.id);

  return {
    ...mapIssue({ ...row, parent_key: parent?.key }, ctx, { description: true }),
    parent: parent ? { key: parent.key, title: parent.title, status: parent.status } : null,
    subtasks: children.map((c) => mapIssue(c, ctx)),
    progress: progressOf(children),
    commentCount: commentRes.rows[0].n,
    permissions: {
      ...permissions,
      // Where this caller may move the issue: the arrows leaving its status (a Manager: anywhere).
      nextStatuses: permissions.canChangeStatus ? nextStatuses(workflow, row.status, { isManager: access.role === 'MANAGER' }) : [],
    },
  };
}

export async function getIssue(user, key) {
  const { row, access } = await loadWithAccess(user, key);
  return buildDetail(user, row, access);
}

// ------------------------------------------------------------------ update

export async function updateIssue(user, key, body) {
  const { row, access } = await loadWithAccess(user, key);
  if (!canEditIssue(access)) throw forbidden('FORBIDDEN', 'Only a project Manager can edit issues');

  const sets = [];
  const params = [];
  const set = (column, value) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };

  if (body.title !== undefined) set('title', body.title);
  if (body.description !== undefined) set('description', body.description);
  if (body.priority !== undefined) set('priority', body.priority);
  if (body.dueDate !== undefined) set('due_date', body.dueDate);
  if (body.typeId !== undefined) {
    assertTypeChangeAllowed(row);
    assertStandaloneType(await getIssueTypes(row.project_id), body.typeId);
    set('type_id', body.typeId);
  }
  let newAssignee;
  if (body.assigneeId !== undefined) {
    // The same person again is no assignment: finished work may still belong to someone who left.
    newAssignee = body.assigneeId && body.assigneeId === row.assignee_id
      ? row.assignee_id
      : await resolveAssignee(access, row.project_id, body.assigneeId);
    set('assignee_id', newAssignee);
  }

  params.push(row.id);
  const updated = await inTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE issues SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length} RETURNING *`,
      params,
    );
    if (newAssignee && newAssignee !== row.assignee_id) await announceAssigned(rows[0], newAssignee, user.id, client);
    const { changes, assigneeChanged } = diffIssue(row, body, { assigneeId: newAssignee });
    if (Object.keys(changes).length) {
      await logActivity(client, { projectId: row.project_id, actorId: user.id, action: 'ISSUE_UPDATED', issue: row, details: { changes } });
    }
    if (assigneeChanged) {
      await logActivity(client, {
        projectId: row.project_id, actorId: user.id, action: 'ISSUE_ASSIGNED', issue: row,
        details: { from: row.assignee_id ?? null, to: newAssignee ?? null },
      });
    }
    return rows[0];
  });
  return buildDetail(user, updated, access);
}

/**
 * Moves an issue to another status of its project's workflow. A Developer (on their own issue) may only
 * follow an arrow leaving the current status; a Manager may skip steps. The workflow is read fresh, so a
 * Manager's change to it applies at once.
 */
export async function changeStatus(user, key, { status, confirm }) {
  const { row, access } = await loadWithAccess(user, key);
  if (!canChangeStatus(access, row, user.id)) {
    throw forbidden('FORBIDDEN', 'Only a Manager, or the Developer the issue is assigned to, can change its status');
  }
  if (row.status === status) return buildDetail(user, row, access);

  const workflow = await getWorkflow(row.project_id, { fresh: true });
  const target = findStatus(workflow, status);
  if (!target) throw badRequest('UNKNOWN_STATUS', `"${status}" is not a status of this project`);
  const isManager = access.role === 'MANAGER';
  if (!canTransition(workflow, row.status, status, { isManager })) {
    const allowed = nextStatuses(workflow, row.status, { isManager });
    const fromName = findStatus(workflow, row.status)?.name ?? row.status;
    throw conflict(
      'TRANSITION_NOT_ALLOWED',
      `The workflow does not allow moving from "${fromName}" to "${target.name}"`,
      { from: row.status, to: status, allowed },
    );
  }

  if (target.category === 'DONE' && !confirm) {
    const { rows: children } = await query('SELECT status, status_category FROM issues WHERE parent_id = $1', [row.id]);
    const unfinished = unfinishedCount(children);
    if (unfinished > 0) {
      // A warning, not a block: the client repeats the request with { confirm: true }.
      throw conflict('UNFINISHED_SUBTASKS', `${unfinished} subtask(s) are not done yet`, { unfinished });
    }
  }

  const source = findStatus(workflow, row.status);
  const move = {
    from: row.status, to: status,
    fromName: source?.name ?? row.status, toName: target.name,
    fromCategory: row.status_category, toCategory: target.category,
  };
  const updated = await inTransaction(async (client) => {
    // Lock the sprint before the issue (the same order as completing a sprint), so it cannot be completed in between.
    if (row.sprint_id) await client.query('SELECT 1 FROM sprints WHERE id = $1 FOR SHARE', [row.sprint_id]);
    // Everything above was decided on `row`; if someone else moved the issue meanwhile, decide again.
    const { rows: [now] } = await client.query('SELECT status, assignee_id FROM issues WHERE id = $1 FOR UPDATE', [row.id]);
    if (!now) throw issueNotFound();
    if (now.status !== row.status || (!isManager && now.assignee_id !== row.assignee_id)) {
      throw conflict('ISSUE_CHANGED', 'Someone else changed this issue at the same moment. Reload and try again');
    }
    const { rows } = await client.query(
      `UPDATE issues SET status = $1, status_category = $2::varchar, updated_at = now(),
              completed_at = CASE WHEN $2::varchar = 'DONE' THEN COALESCE(completed_at, now()) END
       WHERE id = $3 RETURNING *`,
      [status, target.category, row.id],
    );
    await publish('issue.status_changed', {
      issueKey: row.key, projectId: row.project_id, ...move, changedBy: user.id,
      reporterId: row.reporter_id, assigneeId: row.assignee_id,
    }, client);
    await logActivity(client, {
      projectId: row.project_id, actorId: user.id, action: 'STATUS_CHANGED', issue: row, details: move,
    });
    if (target.category !== 'DONE') {
      const [reopened] = await releaseReopened(client, { issueId: row.id });
      if (reopened) {
        await logReopened(client, row.project_id, user.id, reopened);
        return { ...rows[0], sprint_id: null };
      }
    }
    return rows[0];
  });
  return buildDetail(user, updated, access);
}

// ------------------------------------------------------------------ delete

export async function deleteIssue(user, key, { confirm }) {
  const { row, access } = await loadWithAccess(user, key);
  if (!canDeleteIssue(access)) throw forbidden('FORBIDDEN', 'Only a project Manager can delete issues');

  const { rows } = await query('SELECT COUNT(*)::int AS n FROM issues WHERE parent_id = $1', [row.id]);
  if (rows[0].n > 0 && !confirm) {
    throw conflict('HAS_SUBTASKS', `This issue has ${rows[0].n} subtask(s); deleting it deletes them too`, { subtasks: rows[0].n });
  }
  await inTransaction(async (client) => {
    await client.query('DELETE FROM issues WHERE id = $1', [row.id]); // subtasks cascade
    await logActivity(client, {
      projectId: row.project_id, actorId: user.id, action: 'ISSUE_DELETED', issue: row,
      details: { title: row.title, subtasks: rows[0].n },
    });
  });
}
