import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireInternalKey } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loadWorkflow } from '../services/workflowService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/errors.js';
import { idParamSchema, memberParamSchema } from '../validation/schemas.js';

/*
 * Service-to-service endpoints (header X-Internal-API-Key). Reachable only inside the
 * cluster: the gateway never routes /internal. Used by the Issue Service to ask
 * "is this user a member, with which role?" and to read the project key, issue types and workflow.
 */
const router = Router();
router.use(requireInternalKey);

const typeRow = (r) => ({
  id: r.id, name: r.name, icon: r.icon, color: r.color, category: r.category, isSystem: r.is_system, position: r.position,
});

router.get(
  '/projects/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { rows } = await query('SELECT id, key, name FROM projects WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw notFound('PROJECT_NOT_FOUND', 'Project not found');
    res.json(rows[0]);
  }),
);

router.get(
  '/projects/:id/members/:userId',
  validate({ params: memberParamSchema }),
  asyncHandler(async (req, res) => {
    const { rows: p } = await query('SELECT id, key FROM projects WHERE id = $1', [req.params.id]);
    if (!p[0]) throw notFound('PROJECT_NOT_FOUND', 'Project not found');
    const { rows } = await query(
      'SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2',
      [req.params.id, req.params.userId],
    );
    res.json({
      projectId: p[0].id,
      projectKey: p[0].key,
      userId: req.params.userId,
      isMember: rows.length > 0,
      role: rows[0]?.role ?? null,
    });
  }),
);

router.get(
  '/projects/:id/issue-types',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { rows: p } = await query('SELECT id FROM projects WHERE id = $1', [req.params.id]);
    if (!p[0]) throw notFound('PROJECT_NOT_FOUND', 'Project not found');
    const { rows } = await query('SELECT * FROM issue_types WHERE project_id = $1 ORDER BY position', [req.params.id]);
    res.json({ data: rows.map(typeRow) });
  }),
);

router.get(
  '/projects/:id/workflow',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { rows: p } = await query('SELECT id FROM projects WHERE id = $1', [req.params.id]);
    if (!p[0]) throw notFound('PROJECT_NOT_FOUND', 'Project not found');
    res.json(await loadWorkflow(req.params.id));
  }),
);

// For the admin system dashboard.
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT (SELECT COUNT(*)::int FROM projects) AS projects,
              (SELECT COUNT(*)::int FROM project_members) AS memberships`,
    );
    res.json(rows[0]);
  }),
);

export default router;
