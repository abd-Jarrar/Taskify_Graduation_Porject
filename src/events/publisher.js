import { logger } from '../logger.js';

/**
 * Domain event publisher.
 *
 * Events emitted by this service:
 *   - user.deactivated  { userId }
 *   - user.deleted      { userId }
 *
 * For now events are only logged. When the message broker (e.g. RabbitMQ)
 * is added, replace the body of this function with a broker publish call.
 * The rest of the service does not need to change.
 */
export async function publish(event, payload) {
  logger.info('event', { event, payload });
}
