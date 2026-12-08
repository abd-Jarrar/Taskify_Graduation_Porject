import express from 'express';
import helmet from 'helmet';
import { pool } from './db/pool.js';
import { logger } from './logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import internalRoutes from './routes/internal.routes.js';
import adminRoutes from './routes/admin.routes.js';
import projectsRoutes from './routes/projects.routes.js';

const app = express();

app.disable('x-powered-by');
app.use(helmet());
// No CORS here: the API gateway owns it.
app.use(express.json({ limit: '100kb' }));

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('request', {
      requestId: req.headers['x-request-id'],
      method: req.method,
      path: req.originalUrl.split('?')[0], // query strings can contain emails
      status: res.statusCode,
      ms: Date.now() - start,
    });
  });
  next();
});

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'project-service' });
  } catch {
    res.status(503).json({ status: 'unavailable', service: 'project-service' });
  }
});

app.use('/projects', projectsRoutes);
app.use('/admin/stats', adminRoutes);
app.use('/internal', internalRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
