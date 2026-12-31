import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as reports from '../services/reportService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { projectParamSchema, reportCsvQuerySchema, reportQuerySchema } from '../validation/schemas.js';

// Mounted at /projects/:projectId  (the gateway sends /workload and /reports here)
const router = Router({ mergeParams: true });
router.use(authenticate);

router.get('/workload', validate({ params: projectParamSchema }),
  asyncHandler(async (req, res) => res.json(await reports.getWorkload(req.user, req.params.projectId))));

router.get('/reports', validate({ params: projectParamSchema, query: reportQuerySchema }),
  asyncHandler(async (req, res) => res.json(await reports.getReport(req.user, req.params.projectId, req.query))));

router.get('/reports/csv', validate({ params: projectParamSchema, query: reportCsvQuerySchema }),
  asyncHandler(async (req, res) => {
    const { filename, csv } = await reports.getReportCsv(req.user, req.params.projectId, req.query);
    res.type('text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="${filename}"`).send(csv);
  }));

export default router;
