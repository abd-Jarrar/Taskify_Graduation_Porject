import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as members from '../services/memberService.js';
import * as projects from '../services/projectService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  addMemberSchema,
  changeRoleSchema,
  createProjectSchema,
  idParamSchema,
  listMembersQuerySchema,
  listProjectsQuerySchema,
  lookupQuerySchema,
  memberParamSchema,
  updateProjectSchema,
  updateWorkflowSchema,
} from '../validation/schemas.js';

const router = Router();
router.use(authenticate);

// ---- projects
router.post(
  '/',
  validate({ body: createProjectSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await projects.createProject(req.user, req.body))),
);

router.get(
  '/',
  validate({ query: listProjectsQuerySchema }),
  asyncHandler(async (req, res) => res.json(await projects.listProjects(req.user, req.query))),
);

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await projects.getProject(req.user, req.params.id))),
);

router.patch(
  '/:id',
  validate({ params: idParamSchema, body: updateProjectSchema }),
  asyncHandler(async (req, res) => res.json(await projects.updateProject(req.user, req.params.id, req.body))),
);

router.delete(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await projects.deleteProject(req.user, req.params.id);
    res.status(204).end();
  }),
);

router.get(
  '/:id/issue-types',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await projects.listIssueTypes(req.user, req.params.id))),
);

router.get(
  '/:id/workflow',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await projects.getWorkflow(req.user, req.params.id))),
);

router.put(
  '/:id/workflow',
  validate({ params: idParamSchema, body: updateWorkflowSchema }),
  asyncHandler(async (req, res) => res.json(await projects.updateWorkflow(req.user, req.params.id, req.body))),
);

// ---- members
router.get(
  '/:id/members',
  validate({ params: idParamSchema, query: listMembersQuerySchema }),
  asyncHandler(async (req, res) => res.json(await members.listMembers(req.user, req.params.id, req.query))),
);

// Exact-email preview before adding (rate limited per user by the gateway).
router.get(
  '/:id/members/lookup',
  validate({ params: idParamSchema, query: lookupQuerySchema }),
  asyncHandler(async (req, res) => res.json(await members.previewMember(req.user, req.params.id, req.query.email))),
);

router.post(
  '/:id/members',
  validate({ params: idParamSchema, body: addMemberSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await members.addMember(req.user, req.params.id, req.body))),
);

router.patch(
  '/:id/members/:userId',
  validate({ params: memberParamSchema, body: changeRoleSchema }),
  asyncHandler(async (req, res) =>
    res.json(await members.changeRole(req.user, req.params.id, req.params.userId, req.body.role)),
  ),
);

router.delete(
  '/:id/members/:userId',
  validate({ params: memberParamSchema }),
  asyncHandler(async (req, res) => {
    await members.removeMember(req.user, req.params.id, req.params.userId);
    res.status(204).end();
  }),
);

export default router;
