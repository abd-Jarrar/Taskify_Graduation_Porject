import { query } from '../db/pool.js';
import { resolveUsers } from './identityClient.js';
import { loadWithAccess, projectAccess } from './issueService.js';

/** Rows become entries with people resolved to names. Ids inside `details` that name people are replaced by users. */
export async function mapActivityRows(rows) {
  const ids = new Set();
  for (const r of rows) {
    ids.add(r.actor_id);
    const d = r.details ?? {};
    for (const v of [d.userId, d.assigneeId, r.action === 'ISSUE_ASSIGNED' ? d.from : null, r.action === 'ISSUE_ASSIGNED' ? d.to : null]) {
      if (v) ids.add(v);
    }
  }
  const users = await resolveUsers([...ids]);
  const person = (id) => (id ? (users.get(id) ?? { id }) : null);

  return rows.map((r) => {
    const d = { ...(r.details ?? {}) };
    if (r.action === 'ISSUE_ASSIGNED') {
      d.from = person(d.from);
      d.to = person(d.to);
    }
    if (d.userId) d.user = person(d.userId);
    if (d.assigneeId) d.assignee = person(d.assigneeId);
    delete d.userId;
    delete d.assigneeId;
    return {
      id: r.id,
      action: r.action,
      actor: person(r.actor_id),
      issueKey: r.issue_key,
      sprint: r.sprint_name ? { id: r.sprint_id, name: r.sprint_name } : null,
      details: d,
      createdAt: r.created_at,
    };
  });
}

async function page(where, params, { page: p, pageSize }) {
  const { rows: c } = await query(`SELECT COUNT(*)::int AS total FROM activity WHERE ${where}`, params);
  const { rows } = await query(
    `SELECT * FROM activity WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (p - 1) * pageSize],
  );
  return {
    data: await mapActivityRows(rows),
    pagination: { page: p, pageSize, total: c[0].total, totalPages: Math.ceil(c[0].total / pageSize) },
  };
}

export async function listProjectActivity(user, projectId, q) {
  await projectAccess(user, projectId);
  return page('project_id = $1', [projectId], q);
}

/** The history tab of one issue. */
export async function listIssueActivity(user, key, q) {
  const { row } = await loadWithAccess(user, key);
  return page('issue_id = $1', [row.id], q);
}
