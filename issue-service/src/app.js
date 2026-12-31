import express from 'express';
import helmet from 'helmet';
import { pool } from './db/pool.js';
import { logger } from './logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import internalRoutes from './routes/internal.routes.js';
import { issueRoutes, projectIssues } from './routes/issues.routes.js';
import activityRoutes from './routes/activity.routes.js';
import adminStatsRoutes from './routes/adminStats.routes.js';
import reportRoutes from './routes/reports.routes.js';
import sprintRoutes from './routes/sprints.routes.js';
import { withClientDay } from './utils/clientDay.js';

const app = express();

app.disable('x-powered-by');
app.use(helmet());
// No CORS here: the API gateway owns it.
app.use(express.json({ limit: '100kb' }));
app.use(withClientDay);

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('request', {
      requestId: req.headers['x-request-id'],
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      ms: Date.now() - start,
    });
  });
  next();
});

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'issue-service' });
  } catch {
    res.status(503).json({ status: 'unavailable', service: 'issue-service' });
  }
});

app.use('/projects/:projectId/issues', projectIssues);
app.use('/projects/:projectId/sprints', sprintRoutes);
app.use('/projects/:projectId', activityRoutes);
app.use('/projects/:projectId', reportRoutes);
app.use('/admin/stats', adminStatsRoutes);
app.use('/issues', issueRoutes);
app.use('/internal', internalRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
