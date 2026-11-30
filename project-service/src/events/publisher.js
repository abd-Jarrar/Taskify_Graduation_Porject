import { logger } from '../logger.js';

/**
 * Domain event publisher.
 *
 * Events emitted by this service (payloads carry ids only, never emails):
 *   - member.added    { projectId, projectKey, projectName, userId, role, addedBy }
 *   - member.removed  { projectId, projectKey, userId, removedBy, left }
 *   - project.deleted { projectId, projectKey }
 *
 * For now events are only logged. When RabbitMQ is added, replace the body of this function
 * (with the outbox pattern); nothing else in the service changes.
 */
export async function publish(event, payload) {
  logger.info('event', { event, payload });
}
