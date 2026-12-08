import { pool, query } from '../db/pool.js';
import { logActivity } from '../services/activityLog.js';
import { forgetProject } from '../services/projectClient.js';

/*
 * Reactions to events from other services. Each handler is idempotent (running it twice
 * changes nothing the second time), because a broker delivers at least once.
 * The RabbitMQ consumer (src/server.js) just calls dispatch(event, payload); until then the same
 * dispatcher is reachable through POST /internal/events.
 */
const OPEN = "status <> 'DONE'";

async function unassignOpenInProject({ projectId, userId, removedBy, left }, meta) {
  const { rowCount } = await query(
    `UPDATE issues SET assignee_id = NULL, updated_at = now()
     WHERE project_id = $1 AND assignee_id = $2 AND ${OPEN}`,
    [projectId, userId],
  );
  await logActivity(pool, {
    projectId, actorId: removedBy ?? userId, action: 'MEMBER_REMOVED', details: { userId, left: Boolean(left) },
    sourceEventId: meta.eventId, at: meta.at,
  });
  return { unassigned: rowCount };
}

async function recordMemberAdded({ projectId, userId, role, addedBy }, meta) {
  await logActivity(pool, {
    projectId, actorId: addedBy ?? userId, action: 'MEMBER_ADDED', details: { userId, role },
    sourceEventId: meta.eventId, at: meta.at,
  });
  return { logged: true };
}

async function deleteProjectIssues({ projectId }) {
  const { rowCount } = await query('DELETE FROM issues WHERE project_id = $1', [projectId]);
  await query('DELETE FROM sprints WHERE project_id = $1', [projectId]);
  await query('DELETE FROM activity WHERE project_id = $1', [projectId]);
  await query('DELETE FROM issue_counters WHERE project_id = $1', [projectId]);
  forgetProject(projectId);
  return { deleted: rowCount };
}

async function unassignOpenEverywhere({ userId }) {
  const { rowCount } = await query(
    `UPDATE issues SET assignee_id = NULL, updated_at = now() WHERE assignee_id = $1 AND ${OPEN}`,
    [userId],
  );
  return { unassigned: rowCount };
}

const HANDLERS = {
  'member.added': { needs: ['projectId', 'userId'], run: recordMemberAdded },
  'member.removed': { needs: ['projectId', 'userId'], run: unassignOpenInProject },
  'project.deleted': { needs: ['projectId'], run: deleteProjectIssues },
  'user.deactivated': { needs: ['userId'], run: unassignOpenEverywhere },
  'user.deleted': { needs: ['userId'], run: unassignOpenEverywhere },
};

export async function dispatch(event, payload, meta = {}) {
  const h = HANDLERS[event];
  if (!h) return { ignored: true };
  for (const field of h.needs) {
    if (!payload[field]) throw new Error(`Event ${event} needs ${field}`);
  }
  return h.run(payload, meta);
}
