import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as activity from '../services/activityService.js';
import * as comments from '../services/commentService.js';
import * as issues from '../services/issueService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  activityQuerySchema,
  boardQuerySchema,
  calendarQuerySchema,
  changeStatusSchema,
  commentBodySchema,
  commentParamSchema,
  createIssueSchema,
  createSubtaskSchema,
  deleteQuerySchema,
  keyParamSchema,
  listCommentsQuerySchema,
  listIssuesQuerySchema,
  myTasksQuerySchema,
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

// Issues by due date. Under /issues/ for the same reason as the board.
projectIssues.get(
  '/calendar',
  validate({ params: projectParamSchema, query: calendarQuerySchema }),
  asyncHandler(async (req, res) => res.json(await issues.getCalendar(req.user, req.params.projectId, req.query))),
);

// Mounted at /issues
export const issueRoutes = Router();
issueRoutes.use(authenticate);

// "My tasks" (registered before /:key; "mine" is not a valid issue key anyway).
issueRoutes.get(
  '/mine',
  validate({ query: myTasksQuerySchema }),
  asyncHandler(async (req, res) => res.json(await issues.listMyTasks(req.user, req.query))),
);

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

issueRoutes.get(
  '/:key/comments',
  validate({ params: keyParamSchema, query: listCommentsQuerySchema }),
  asyncHandler(async (req, res) => res.json(await comments.listComments(req.user, req.params.key, req.query))),
);

issueRoutes.post(
  '/:key/comments',
  validate({ params: keyParamSchema, body: commentBodySchema }),
  asyncHandler(async (req, res) => res.status(201).json(await comments.createComment(req.user, req.params.key, req.body))),
);

issueRoutes.patch(
  '/:key/comments/:commentId',
  validate({ params: commentParamSchema, body: commentBodySchema }),
  asyncHandler(async (req, res) =>
    res.json(await comments.updateComment(req.user, req.params.key, req.params.commentId, req.body)),
  ),
);

issueRoutes.delete(
  '/:key/comments/:commentId',
  validate({ params: commentParamSchema }),
  asyncHandler(async (req, res) => {
    await comments.deleteComment(req.user, req.params.key, req.params.commentId);
    res.status(204).end();
  }),
);

issueRoutes.get(
  '/:key/activity',
  validate({ params: keyParamSchema, query: activityQuerySchema }),
  asyncHandler(async (req, res) => res.json(await activity.listIssueActivity(req.user, req.params.key, req.query))),
);
