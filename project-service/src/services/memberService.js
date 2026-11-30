import { pool, query } from '../db/pool.js';
import { canManageMembers, wouldLeaveNoManager } from '../domain/permissions.js';
import { publish } from '../events/publisher.js';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors.js';
import { lookupByEmail, resolveUsers } from './identityClient.js';
import { loadAccess } from './projectService.js';

const toMember = (r, users) => ({
  userId: r.user_id,
  role: r.role,
  joinedAt: r.joined_at,
  addedBy: r.added_by,
  user: users.get(r.user_id) ?? { id: r.user_id },
});

async function requireManagerAccess(user, projectId) {
  const ctx = await loadAccess(user, projectId);
  if (!canManageMembers(ctx.access)) {
    throw forbidden('FORBIDDEN', 'Only a project Manager or an admin can manage members');
  }
  return ctx;
}

export async function listMembers(user, projectId, { page, pageSize }) {
  await loadAccess(user, projectId);
  const { rows: c } = await query('SELECT COUNT(*)::int AS total FROM project_members WHERE project_id = $1', [projectId]);
  const { rows } = await query(
    `SELECT * FROM project_members WHERE project_id = $1
     ORDER BY CASE role WHEN 'MANAGER' THEN 0 WHEN 'DEVELOPER' THEN 1 ELSE 2 END, joined_at, user_id
     LIMIT $2 OFFSET $3`,
    [projectId, pageSize, (page - 1) * pageSize],
  );
  const users = await resolveUsers(rows.map((r) => r.user_id));
  return {
    data: rows.map((r) => toMember(r, users)),
    pagination: { page, pageSize, total: c[0].total, totalPages: Math.ceil(c[0].total / pageSize) },
  };
}

/** Step 1 of "Direct Add": exact-email preview. Returns one user or 404, never a list. */
export async function previewMember(user, projectId, email) {
  await requireManagerAccess(user, projectId);
  const found = await lookupByEmail(email);
  if (!found) throw notFound('USER_NOT_FOUND', 'No user with this email');
  const { rows } = await query('SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2', [projectId, found.id]);
  const alreadyMember = rows.length > 0;
  return {
    user: { id: found.id, name: found.name, email: found.email, avatarUrl: found.avatarUrl },
    isActive: found.isActive,
    alreadyMember,
    canBeAdded: found.isActive && !alreadyMember,
  };
}

/** Step 2 of "Direct Add": the Manager confirmed the preview and picked a role. */
export async function addMember(user, projectId, { email, role }) {
  const { project } = await requireManagerAccess(user, projectId);
  const found = await lookupByEmail(email);
  if (!found) throw notFound('USER_NOT_FOUND', 'No user with this email');
  if (!found.isActive) throw badRequest('USER_DEACTIVATED', 'This user account is deactivated');

  const client = await pool.connect();
  let row;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO project_members (project_id, user_id, role, added_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, user_id) DO NOTHING RETURNING *`,
      [projectId, found.id, role, user.id],
    );
    if (!rows[0]) throw new AppError(409, 'ALREADY_MEMBER', 'This user is already a member of the project');
    row = rows[0];
    // Same transaction as the insert (outbox), so the notification event cannot be lost.
    await publish('member.added', {
      projectId,
      projectKey: project.key,
      projectName: project.name,
      userId: found.id,
      role,
      addedBy: user.id,
    }, client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return toMember(row, new Map([[found.id, found]]));
}

/** Runs `fn(client, members)` with the project row locked, so two role changes can't both remove the last Manager. */
async function withLockedMembers(projectId, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
    const { rows: members } = await client.query('SELECT user_id, role FROM project_members WHERE project_id = $1', [projectId]);
    const result = await fn(client, members);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function changeRole(user, projectId, targetUserId, role) {
  await requireManagerAccess(user, projectId);
  const row = await withLockedMembers(projectId, async (client, members) => {
    if (!members.some((m) => m.user_id === targetUserId)) {
      throw notFound('MEMBER_NOT_FOUND', 'This user is not a member of the project');
    }
    if (wouldLeaveNoManager(members, targetUserId, role)) {
      throw badRequest('LAST_MANAGER', 'A project must keep at least one Manager');
    }
    const { rows } = await client.query(
      'UPDATE project_members SET role = $1 WHERE project_id = $2 AND user_id = $3 RETURNING *',
      [role, projectId, targetUserId],
    );
    return rows[0];
  });
  const users = await resolveUsers([targetUserId]);
  return toMember(row, users);
}

/** A Manager (or admin) removes anyone; any member may remove themselves ("leave"). */
export async function removeMember(user, projectId, targetUserId) {
  const { project, access } = await loadAccess(user, projectId);
  const leaving = targetUserId === user.id;
  if (!leaving && !canManageMembers(access)) {
    throw forbidden('FORBIDDEN', 'Only a project Manager or an admin can remove other members');
  }

  await withLockedMembers(projectId, async (client, members) => {
    if (!members.some((m) => m.user_id === targetUserId)) {
      throw notFound('MEMBER_NOT_FOUND', 'This user is not a member of the project');
    }
    if (wouldLeaveNoManager(members, targetUserId, null)) {
      throw badRequest('LAST_MANAGER', 'The last Manager cannot be removed or leave; promote someone else first');
    }
    await client.query('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2', [projectId, targetUserId]);
    // The Issue Service unassigns this user's open issues when it receives this event.
    await publish('member.removed', {
      projectId,
      projectKey: project.key,
      userId: targetUserId,
      removedBy: user.id,
      left: leaving,
    }, client);
  });
}
