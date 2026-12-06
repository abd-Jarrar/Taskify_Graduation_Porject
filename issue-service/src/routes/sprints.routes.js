import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as sprints from '../services/sprintService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createSprintSchema,
  extendSprintSchema,
  moveIssuesSchema,
  projectParamSchema,
  sprintParamSchema,
  updateSprintSchema,
} from '../validation/schemas.js';

// Mounted at /projects/:projectId/sprints (the gateway sends these paths here)
const router = Router({ mergeParams: true });
router.use(authenticate);

router.get('/', validate({ params: projectParamSchema }),
  asyncHandler(async (req, res) => res.json(await sprints.listSprints(req.user, req.params.projectId))));

router.post('/', validate({ params: projectParamSchema, body: createSprintSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await sprints.createSprint(req.user, req.params.projectId, req.body))));

// Planning: move issues into a sprint, or back to the backlog (sprintId null). Declared before /:sprintId routes.
router.post('/move', validate({ params: projectParamSchema, body: moveIssuesSchema }),
  asyncHandler(async (req, res) => res.json(await sprints.moveIssues(req.user, req.params.projectId, req.body))));

router.patch('/:sprintId', validate({ params: sprintParamSchema, body: updateSprintSchema }),
  asyncHandler(async (req, res) => res.json(await sprints.updateSprint(req.user, req.params.projectId, req.params.sprintId, req.body))));

router.delete('/:sprintId', validate({ params: sprintParamSchema }),
  asyncHandler(async (req, res) => {
    await sprints.deleteSprint(req.user, req.params.projectId, req.params.sprintId);
    res.status(204).end();
  }));

router.post('/:sprintId/start', validate({ params: sprintParamSchema }),
  asyncHandler(async (req, res) => res.json(await sprints.startSprint(req.user, req.params.projectId, req.params.sprintId))));

router.post('/:sprintId/complete', validate({ params: sprintParamSchema }),
  asyncHandler(async (req, res) => res.json(await sprints.completeSprint(req.user, req.params.projectId, req.params.sprintId))));

router.post('/:sprintId/extend', validate({ params: sprintParamSchema, body: extendSprintSchema }),
  asyncHandler(async (req, res) => res.json(await sprints.extendSprint(req.user, req.params.projectId, req.params.sprintId, req.body))));

export default router;
