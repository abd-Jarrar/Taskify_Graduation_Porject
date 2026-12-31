import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { logger } from './logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { uploadsProxy } from './middleware/proxy.js';
import { ipLimiter } from './middleware/rateLimit.js';
import { requestContext } from './middleware/requestContext.js';
import apiRoutes from './routes/api.js';
import healthRoutes from './routes/health.js';
import { isSafePath } from './routes/table.js';
import { AppError } from './utils/errors.js';

const app = express();

app.set('trust proxy', config.TRUST_PROXY);
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: config.corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Client-Day'],
    exposedHeaders: ['X-Request-Id', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
    maxAge: 600,
  }),
);
app.use(requestContext);

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('request', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl.split('?')[0], // query strings can contain emails
      status: res.statusCode,
      service: req.gateway?.service,
      userId: req.user?.id,
      ms: Date.now() - start,
    });
  });
  next();
});

app.use(healthRoutes);
app.use(ipLimiter);

// Public avatars (GET/HEAD only), served by the Identity Service.
app.use(
  '/uploads',
  (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) return next(new AppError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed'));
    if (!isSafePath(req.originalUrl.split('?')[0])) return next(new AppError(400, 'INVALID_PATH', 'Invalid request path'));
    next();
  },
  uploadsProxy,
);

app.use('/api', apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
