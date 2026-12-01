import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as issues from '../services/issueService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  boardQuerySchema,
  changeStatusSchema,
  createIssueSchema,
  createSubtaskSchema,
  deleteQuerySchema,
  keyParamSchema,
  listIssuesQuerySchema,
  projectParamSchema,
  updateIssueSchema,
} from '../validation/schemas.js';

// Mounted at /projects/:projectId/issues (the gateway sends these paths here)
export const projectIssues = Router({ mergeParams: true });
projectIssues.use(authenticate);

projectIssues.post(
  '/',
  validate({ params: projectParamSchema, body: createIssueSchema }),
  asyncHandler(async (req, res) =>
    res.status(201).json(await issues.createIssue(req.user, req.params.projectId, req.body)),
  ),
);

projectIssues.get(
  '/',
  validate({ params: projectParamSchema, query: listIssuesQuerySchema }),
  asyncHandler(async (req, res) => res.json(await issues.listIssues(req.user, req.params.projectId, req.query))),
);

// The Kanban board. Lives under /issues/board so the gateway's existing "project issues" rule covers it.
projectIssues.get(
  '/board',
  validate({ params: projectParamSchema, query: boardQuerySchema }),
  asyncHandler(async (req, res) => res.json(await issues.getBoard(req.user, req.params.projectId, req.query))),
);

// Mounted at /issues
export const issueRoutes = Router();
issueRoutes.use(authenticate);

issueRoutes.get(
  '/:key',
  validate({ params: keyParamSchema }),
  asyncHandler(async (req, res) => res.json(await issues.getIssue(req.user, req.params.key))),
);

issueRoutes.patch(
  '/:key',
  validate({ params: keyParamSchema, body: updateIssueSchema }),
  asyncHandler(async (req, res) => res.json(await issues.updateIssue(req.user, req.params.key, req.body))),
);

issueRoutes.patch(
  '/:key/status',
  validate({ params: keyParamSchema, body: changeStatusSchema }),
  asyncHandler(async (req, res) => res.json(await issues.changeStatus(req.user, req.params.key, req.body))),
);

issueRoutes.delete(
  '/:key',
  validate({ params: keyParamSchema, query: deleteQuerySchema }),
  asyncHandler(async (req, res) => {
    await issues.deleteIssue(req.user, req.params.key, req.query);
    res.status(204).end();
  }),
);

issueRoutes.post(
  '/:key/subtasks',
  validate({ params: keyParamSchema, body: createSubtaskSchema }),
  asyncHandler(async (req, res) =>
    res.status(201).json(await issues.createSubtask(req.user, req.params.key, req.body)),
  ),
);
