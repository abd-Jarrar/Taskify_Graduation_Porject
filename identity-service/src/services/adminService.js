import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { pool, query } from '../db/pool.js';
import { publish } from '../events/publisher.js';
import { AppError, badRequest, notFound } from '../utils/errors.js';
import { toUser } from '../utils/mappers.js';
import { recordAudit } from './auditService.js';

/*
 * Every state-changing admin action runs in ONE transaction together with its audit entry:
 * either the change and its log line are both saved, or neither is.
 *
 * An admin can never change their own role/status or delete themselves. Since only an
 * active admin can perform these actions (checked against the database on every /admin
 * request), at least one active admin, the one acting, always remains.
 */
const assertNotSelf = (actorId, targetId) => {
  if (actorId === targetId) {
    throw badRequest('CANNOT_MODIFY_SELF', 'You cannot perform this action on your own account');
  }
};

async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function lockTarget(client, id) {
  const { rows } = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw notFound('USER_NOT_FOUND', 'User not found');
  return rows[0];
}

const revoke = (client, userId) =>
  client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);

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

export async function createUser(actor, { name, email, password, role }) {
  const hash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
  try {
    return await withTx(async (client) => {
      const { rows } = await client.query(
        'INSERT INTO users (name, email, password_hash, global_role) VALUES ($1, $2, $3, $4) RETURNING *',
        [name, email, hash, role],
      );
      const user = rows[0];
      await recordAudit(client, { actor, action: 'USER_CREATED', target: user, details: { role } });
      return toUser(user);
    });
  } catch (err) {
    if (err.code === '23505') throw new AppError(409, 'EMAIL_TAKEN', 'Email is already registered');
    throw err;
  }
}

export async function changeRole(actor, targetId, role) {
  assertNotSelf(actor.id, targetId);
  return withTx(async (client) => {
    const before = await lockTarget(client, targetId);
    if (before.global_role === role) return toUser(before);
    const { rows } = await client.query(
      'UPDATE users SET global_role = $1, updated_at = now() WHERE id = $2 RETURNING *',
      [role, targetId],
    );
    await recordAudit(client, {
      actor,
      action: 'ROLE_CHANGED',
      target: before,
      details: { from: before.global_role, to: role },
    });
    return toUser(rows[0]);
  });
}

export async function setStatus(actor, targetId, isActive) {
  assertNotSelf(actor.id, targetId);
  const user = await withTx(async (client) => {
    const before = await lockTarget(client, targetId);
    if (before.is_active === isActive) return { user: before, changed: false };
    const { rows } = await client.query(
      'UPDATE users SET is_active = $1, updated_at = now() WHERE id = $2 RETURNING *',
      [isActive, targetId],
    );
    if (!isActive) await revoke(client, targetId);
    await recordAudit(client, {
      actor,
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      target: before,
    });
    // Saved in the same transaction (outbox): the event exists if and only if the change was committed.
    if (!isActive) await publish('user.deactivated', { userId: targetId }, client);
    return { user: rows[0], changed: true };
  });

  return toUser(user.user);
}

export async function resetPassword(actor, targetId, newPassword) {
  const hash = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
  await withTx(async (client) => {
    const target = await lockTarget(client, targetId);
    await client.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [hash, targetId]);
    await revoke(client, targetId);
    await recordAudit(client, { actor, action: 'PASSWORD_RESET', target });
  });
}

export async function deleteUser(actor, targetId) {
  assertNotSelf(actor.id, targetId);
  await withTx(async (client) => {
    const target = await lockTarget(client, targetId);
    await client.query('DELETE FROM users WHERE id = $1', [targetId]);
    await recordAudit(client, { actor, action: 'USER_DELETED', target, details: { role: target.global_role } });
    await publish('user.deleted', { userId: targetId }, client);
  });
}
