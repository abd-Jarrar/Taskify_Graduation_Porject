import { pool, query } from '../db/pool.js';
import { buildIssueTypes } from '../domain/issueTypes.js';
import { buildWorkflow } from '../domain/workflow.js';
import {
  accessOf,
  canDeleteProject,
  canEditProject,
  canView,
} from '../domain/permissions.js';
import { publish } from '../events/publisher.js';
import { AppError, forbidden, notFound } from '../utils/errors.js';
import { resolveUsers } from './identityClient.js';
import { insertWorkflow, loadWorkflow, updateWorkflow as saveWorkflow } from './workflowService.js';

export const projectNotFound = () => notFound('PROJECT_NOT_FOUND', 'Project not found');

const toIssueType = (r) => ({
  id: r.id,
  name: r.name,
  icon: r.icon,
  color: r.color,
  category: r.category,
  isSystem: r.is_system,
  position: r.position,
});

const toProject = (r, users, extra = {}) => ({
  id: r.id,
  key: r.key,
  name: r.name,
  description: r.description,
  createdBy: users.get(r.created_by) ?? { id: r.created_by },
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  ...extra,
});

/**
 * Loads a project and the caller's access to it.
 * Anyone who may not see the project gets 404 (its existence is not revealed).
 */
export async function loadAccess(user, projectId, db = pool) {
  const { rows } = await db.query('SELECT * FROM projects WHERE id = $1', [projectId]);
  const project = rows[0];
  if (!project) throw projectNotFound();
  const { rows: m } = await db.query(
    'SELECT * FROM project_members WHERE project_id = $1 AND user_id = $2',
    [projectId, user.id],
  );
  const access = accessOf(user, m[0]);
  if (!canView(access)) throw projectNotFound();
  return { project, access };
}

// ---------------------------------------------------------------- create

export async function createProject(user, { name, key, description, issueTypes, workflow }) {
  const types = buildIssueTypes(issueTypes); // validates before touching the database
  const flow = buildWorkflow(workflow);

  const client = await pool.connect();
  let projectId;
  try {
    await client.query('BEGIN');
    let project;
    try {
      const { rows } = await client.query(
        'INSERT INTO projects (key, name, description, created_by) VALUES ($1, $2, $3, $4) RETURNING *',
        [key, name, description, user.id],
      );
      project = rows[0];
    } catch (err) {
      if (err.code === '23505') throw new AppError(409, 'KEY_TAKEN', `The project key "${key}" is already in use`);
      throw err;
    }
    projectId = project.id;

    await client.query(
      "INSERT INTO project_members (project_id, user_id, role, added_by) VALUES ($1, $2, 'MANAGER', $2)",
      [projectId, user.id],
    );
    for (const t of types) {
      await client.query(
        `INSERT INTO issue_types (project_id, name, icon, color, category, is_system, position)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [projectId, t.name, t.icon, t.color, t.category, t.isSystem, t.position],
      );
    }
    await insertWorkflow(client, projectId, flow);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getProject(user, projectId);
}

// ---------------------------------------------------------------- read

export async function listProjects(user, { page, pageSize, search, scope }) {
  if (scope === 'all' && user.role !== 'ADMIN') {
    throw forbidden('FORBIDDEN', 'Only admins can list all projects');
  }
  const params = [user.id];
  const where = [];
  const join = scope === 'all' ? 'LEFT JOIN' : 'JOIN';

  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(p.name ILIKE $${params.length} OR p.key ILIKE $${params.length})`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = `FROM projects p ${join} project_members m ON m.project_id = p.id AND m.user_id = $1 ${clause}`;

  const { rows: c } = await query(`SELECT COUNT(*)::int AS total ${from}`, params);
  const { rows } = await query(
    `SELECT p.*, m.role AS my_role,
            (SELECT COUNT(*)::int FROM project_members x WHERE x.project_id = p.id) AS member_count
     ${from}
     ORDER BY p.created_at DESC, p.id
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );

  const users = await resolveUsers(rows.map((r) => r.created_by));
  return {
    data: rows.map((r) => toProject(r, users, { myRole: r.my_role, memberCount: r.member_count })),
    pagination: { page, pageSize, total: c[0].total, totalPages: Math.ceil(c[0].total / pageSize) },
  };
}

export async function listIssueTypes(user, projectId) {
  await loadAccess(user, projectId);
  const { rows } = await query('SELECT * FROM issue_types WHERE project_id = $1 ORDER BY position', [projectId]);
  return { data: rows.map(toIssueType) };
}

export async function getProject(user, projectId) {
  const { project, access } = await loadAccess(user, projectId);
  const [{ rows: types }, { rows: count }, workflow] = await Promise.all([
    query('SELECT * FROM issue_types WHERE project_id = $1 ORDER BY position', [projectId]),
    query('SELECT COUNT(*)::int AS n FROM project_members WHERE project_id = $1', [projectId]),
    loadWorkflow(projectId),
  ]);
  const users = await resolveUsers([project.created_by]);
  return toProject(project, users, {
    myRole: access.role,
    memberCount: count[0].n,
    issueTypes: types.map(toIssueType),
    workflow,
  });
}

export async function getWorkflow(user, projectId) {
  await loadAccess(user, projectId);
  return loadWorkflow(projectId);
}

export async function updateWorkflow(user, projectId, body) {
  const { access } = await loadAccess(user, projectId);
  return saveWorkflow(user, access, projectId, body);
}

// ---------------------------------------------------------------- update / delete

export async function updateProject(user, projectId, { name, description }) {
  const { access } = await loadAccess(user, projectId);
  if (!canEditProject(access)) throw forbidden('FORBIDDEN', 'Only a project Manager can edit the project');
  await query(
    `UPDATE projects SET name = COALESCE($1, name), description = COALESCE($2, description), updated_at = now()
     WHERE id = $3`,
    [name ?? null, description ?? null, projectId],
  );
  return getProject(user, projectId);
}

export async function deleteProject(user, projectId) {
  const { project, access } = await loadAccess(user, projectId);
  if (!canDeleteProject(access)) throw forbidden('FORBIDDEN', 'Only a project Manager or an admin can delete the project');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM projects WHERE id = $1', [projectId]); // members, types and statuses cascade
    // The Issue Service deletes the project's issues, the Notification Service its notifications.
    await publish('project.deleted', { projectId, projectKey: project.key }, client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
