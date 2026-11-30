import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../logger.js';

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl.split('?')[0]} not found`));
}

// Same error shape as every service: { error: { code, message, details? } }
export function errorHandler(err, req, res, _next) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong';
  let details;

  if (err instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed';
    details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  } else if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body is not valid JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body too large';
  }

  if (status >= 500) {
    logger.error('unhandled error', { requestId: req.headers['x-request-id'], path: req.originalUrl, error: err.message, stack: err.stack });
  }
  if (res.headersSent) return res.end();

  const body = { error: { code, message } };
  if (details) body.error.details = details;
  res.status(status).json(body);
}
