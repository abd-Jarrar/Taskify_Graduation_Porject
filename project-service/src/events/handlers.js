import { query } from '../db/pool.js';
import { forgetUser } from '../services/identityClient.js';

/*
 * Reactions to events from other services, idempotent because delivery is at least once.
 * The RabbitMQ consumer (src/server.js) and, without a broker, POST /internal/events both call dispatch().
 */

/**
 * A deleted account leaves every project. If it was a project's only Manager, an admin can add another one.
 * No member.removed events: the Issue Service handles user.deleted by itself.
 */
async function removeEverywhere({ userId }) {
  forgetUser(userId);
  const { rowCount } = await query('DELETE FROM project_members WHERE user_id = $1', [userId]);
  return { removed: rowCount };
}

const HANDLERS = { 'user.deleted': removeEverywhere };
export const HANDLED_EVENTS = Object.keys(HANDLERS);

export async function dispatch(event, payload) {
  const run = HANDLERS[event];
  if (!run) return { ignored: true };
  if (!payload.userId) throw new Error(`Event ${event} needs userId`);
  return run(payload);
}
