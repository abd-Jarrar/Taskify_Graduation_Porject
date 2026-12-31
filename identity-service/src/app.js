import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import adminRoutes from './routes/admin.routes.js';
import authRoutes from './routes/auth.routes.js';
import internalRoutes from './routes/internal.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import usersRoutes from './routes/users.routes.js';
import { logger } from './logger.js';

const app = express();

app.set('trust proxy', config.TRUST_PROXY);
app.disable('x-powered-by');
// cross-origin resource policy relaxed so the frontend (another origin) can show avatars.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '10kb' }));

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('request', {
      method: req.method,
      path: req.originalUrl.split('?')[0], // query string may contain emails
      status: res.statusCode,
      ms: Date.now() - start,
    });
  });
  next();
});

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'identity-service' });
  } catch {
    res.status(503).json({ status: 'unavailable', service: 'identity-service' });
  }
});

app.use('/uploads', express.static(config.uploadDir, { maxAge: '1d', index: false }));

app.use('/auth', authRoutes);
app.use('/users', usersRoutes);
app.use('/settings', settingsRoutes);
app.use('/admin', adminRoutes);
app.use('/internal', internalRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
