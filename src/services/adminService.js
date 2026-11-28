import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { publish } from '../events/publisher.js';
import { AppError, badRequest, notFound } from '../utils/errors.js';
import { toUser } from '../utils/mappers.js';
import { revokeAllTokens } from './authService.js';

/*
 * An admin can never change their own role/status or delete themselves.
 * Since only admins can perform these actions, at least one active admin
 * (the one acting) always remains: the "last admin" can't be removed.
 */
const assertNotSelf = (actorId, targetId) => {
  if (actorId === targetId) {
    throw badRequest('CANNOT_MODIFY_SELF', 'You cannot perform this action on your own account');
  }
};

export async function listUsers({ page, pageSize, search, role, status }) {
  const where = [];
  const params = [];

  if (search) {
    const escaped = search.replace(/[\\%_]/g, '\\$&');
    params.push(`%${escaped}%`);
    where.push(`(name ILIKE $${params.length} OR email ILIKE $${params.length})`);
  }
  if (role) {
    params.push(role);
    where.push(`global_role = $${params.length}`);
  }
  if (status) where.push(`is_active = ${status === 'active' ? 'TRUE' : 'FALSE'}`); // enum-validated
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows: countRows } = await query(`SELECT COUNT(*)::int AS total FROM users ${clause}`, params);
  const total = countRows[0].total;

  const { rows } = await query(
    `SELECT * FROM users ${clause}
     ORDER BY created_at DESC, id
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );

  return {
    data: rows.map(toUser),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function createUser({ name, email, password, role }) {
  const hash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
  try {
    const { rows } = await query(
      'INSERT INTO users (name, email, password_hash, global_role) VALUES ($1, $2, $3, $4) RETURNING *',
      [name, email, hash, role],
    );
    return toUser(rows[0]);
  } catch (err) {
    if (err.code === '23505') throw new AppError(409, 'EMAIL_TAKEN', 'Email is already registered');
    throw err;
  }
}

export async function changeRole(actorId, targetId, role) {
  assertNotSelf(actorId, targetId);
  const { rows } = await query(
    'UPDATE users SET global_role = $1, updated_at = now() WHERE id = $2 RETURNING *',
    [role, targetId],
  );
  if (!rows[0]) throw notFound('USER_NOT_FOUND', 'User not found');
  return toUser(rows[0]);
}

export async function setStatus(actorId, targetId, isActive) {
  assertNotSelf(actorId, targetId);
  const { rows } = await query(
    'UPDATE users SET is_active = $1, updated_at = now() WHERE id = $2 RETURNING *',
    [isActive, targetId],
  );
  if (!rows[0]) throw notFound('USER_NOT_FOUND', 'User not found');

  if (!isActive) {
    await revokeAllTokens(targetId);
    await publish('user.deactivated', { userId: targetId });
  }
  return toUser(rows[0]);
}

export async function resetPassword(targetId, newPassword) {
  const hash = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
  const { rowCount } = await query(
    'UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2',
    [hash, targetId],
  );
  if (!rowCount) throw notFound('USER_NOT_FOUND', 'User not found');
  await revokeAllTokens(targetId);
}

export async function deleteUser(actorId, targetId) {
  assertNotSelf(actorId, targetId);
  const { rowCount } = await query('DELETE FROM users WHERE id = $1', [targetId]);
  if (!rowCount) throw notFound('USER_NOT_FOUND', 'User not found');
  await publish('user.deleted', { userId: targetId });
}
