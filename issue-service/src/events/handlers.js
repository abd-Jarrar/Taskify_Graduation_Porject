import { pool, query } from '../db/pool.js';
import { logActivity } from '../services/activityLog.js';
import { logReopened, releaseReopened } from '../services/reopened.js';
import { forgetUser } from '../services/identityClient.js';
import { forgetProject, forgetWorkflow } from '../services/projectClient.js';

/*
 * Reactions to events from other services. Each handler is idempotent (running it twice
 * changes nothing the second time), because a broker delivers at least once.
 * The RabbitMQ consumer (src/server.js) and, without a broker, POST /internal/events both call dispatch().
 */
const OPEN = "status_category <> 'DONE'";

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
  forgetUser(userId);
  const { rowCount } = await query(
    `UPDATE issues SET assignee_id = NULL, updated_at = now() WHERE assignee_id = $1 AND ${OPEN}`,
    [userId],
  );
  return { unassigned: rowCount };
}

/**
 * A Manager changed the workflow. Issues of removed statuses move to the chosen replacement, and every
 * issue gets the (possibly changed) category of its status. Plain UPDATEs keyed on the status, so a
 * redelivered event changes nothing more.
 */
async function applyWorkflow({ projectId, replacements = [], statuses = [], changedBy }, meta) {
  const client = await pool.connect();
  let moved = 0;
  try {
    await client.query('BEGIN');
    for (const r of replacements) {
      const { rowCount } = await client.query(
        'UPDATE issues SET status = $3, updated_at = now() WHERE project_id = $1 AND status = $2',
        [projectId, r.from, r.to],
      );
      moved += rowCount;
    }
    if (statuses.length) {
      await client.query(
        `UPDATE issues i SET status_category = s.category,
                completed_at = CASE WHEN s.category = 'DONE' THEN COALESCE(i.completed_at, now()) END
         FROM unnest($2::text[], $3::text[]) AS s (key, category)
         WHERE i.project_id = $1 AND i.status = s.key AND i.status_category <> s.category`,
        [projectId, statuses.map((s) => s.key), statuses.map((s) => s.category)],
      );
    }
    // A finished issue whose status now means "open" must not stay hidden in a completed sprint.
    const reopened = await releaseReopened(client, { projectId });
    if (changedBy) {
      for (const r of reopened) await logReopened(client, projectId, changedBy, r);
      await logActivity(client, {
        projectId, actorId: changedBy, action: 'WORKFLOW_UPDATED',
        details: { replacements, moved }, sourceEventId: meta.eventId, at: meta.at,
      });
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  forgetWorkflow(projectId);
  return { moved };
}

const HANDLERS = {
  'workflow.updated': { needs: ['projectId'], run: applyWorkflow },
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
