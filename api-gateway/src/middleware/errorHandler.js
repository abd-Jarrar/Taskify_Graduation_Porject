import { AppError } from '../utils/errors.js';
import { logger } from '../logger.js';

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl.split('?')[0]} not found`));
}

// Same error shape as the services: { error: { code, message, details? } }
export function errorHandler(err, req, res, _next) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong';
  let details;

  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  }
  if (status >= 500) {
    logger.error('unhandled error', { requestId: req.id, error: err.message, stack: err.stack });
  }
  if (res.headersSent) return res.end();

  const body = { error: { code, message } };
  if (details) body.error.details = details;
  res.status(status).json(body);
}
