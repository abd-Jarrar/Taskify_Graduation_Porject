import { config } from '../config.js';
import { logger } from '../logger.js';
import { AppError } from '../utils/errors.js';

/** GET a sibling service's /internal API. Returns { status, body }; network failures become 503. */
export async function internalGet(baseUrl, path, serviceName) {
  let res;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      headers: { 'x-internal-api-key': config.INTERNAL_API_KEY },
      signal: AbortSignal.timeout(config.SERVICE_TIMEOUT_MS),
    });
  } catch (err) {
    logger.error(`${serviceName} unreachable`, { error: err.message });
    throw new AppError(503, `${serviceName.toUpperCase()}_UNAVAILABLE`, `The ${serviceName} service is not reachable right now`);
  }
  if (res.status === 404) return { status: 404, body: null };
  if (!res.ok) {
    logger.error(`${serviceName} error`, { status: res.status });
    throw new AppError(502, `${serviceName.toUpperCase()}_ERROR`, `The ${serviceName} service returned an unexpected response`);
  }
  return { status: res.status, body: await res.json() };
}
