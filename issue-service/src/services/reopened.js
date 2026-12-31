import { logActivity } from './activityLog.js';

/*
 * A completed sprint is read-only history of finished work. An issue in it that is opened again would be on
 * no board and in no backlog, so it goes back to the backlog with its subtasks.
 */

/** @returns the issues that left their sprint: [{ id, key, sprint_id, sprint_name }]. Pass `issueId` or a whole `projectId`. */
export async function releaseReopened(client, { projectId = null, issueId = null }) {
  const { rows } = await client.query(
    `SELECT i.id, i.key, s.id AS sprint_id, s.name AS sprint_name
     FROM issues i JOIN sprints s ON s.id = i.sprint_id
     WHERE s.status = 'COMPLETED' AND i.parent_id IS NULL AND i.status_category <> 'DONE'
       AND ($1::uuid IS NULL OR i.project_id = $1) AND ($2::uuid IS NULL OR i.id = $2)`,
    [projectId, issueId],
  );
  if (rows.length) {
    const ids = rows.map((r) => r.id);
    await client.query('UPDATE issues SET sprint_id = NULL WHERE id = ANY($1::uuid[]) OR parent_id = ANY($1::uuid[])', [ids]);
  }
  return rows;
}

export const logReopened = (client, projectId, actorId, r) =>
  logActivity(client, {
    projectId, actorId, action: 'ISSUE_SPRINT_CHANGED', issue: r, sprint: { id: r.sprint_id, name: r.sprint_name },
    details: { from: r.sprint_name, to: null, reason: 'REOPENED' },
  });
