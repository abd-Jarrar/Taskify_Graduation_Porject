import bcrypt from 'bcryptjs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { avatarDir, hasValidImageSignature } from '../middleware/upload.js';
import { badRequest, notFound } from '../utils/errors.js';
import { toUser } from '../utils/mappers.js';
import { issueTokens, revokeAllTokens } from './authService.js';

const discard = (filePath) => fsp.unlink(filePath).catch(() => {});

// Stored value is "/uploads/avatars/<file>"; only the file name is trusted.
const removeAvatarFile = (stored) => {
  if (stored) discard(path.join(avatarDir, path.basename(stored)));
};

export async function getById(id) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
  if (!rows[0]) throw notFound('USER_NOT_FOUND', 'User not found');
  return toUser(rows[0]);
}

export async function updateProfile(id, { name }) {
  const { rows } = await query(
    'UPDATE users SET name = COALESCE($1, name), updated_at = now() WHERE id = $2 RETURNING *',
    [name ?? null, id],
  );
  if (!rows[0]) throw notFound('USER_NOT_FOUND', 'User not found');
  return toUser(rows[0]);
}

export async function changePassword(id, { currentPassword, newPassword }) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
  const user = rows[0];
  if (!user) throw notFound('USER_NOT_FOUND', 'User not found');

  const ok = await bcrypt.compare(currentPassword, user.password_hash);
  if (!ok) throw badRequest('INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
  if (currentPassword === newPassword) {
    throw badRequest('PASSWORD_UNCHANGED', 'New password must be different from the current one');
  }

  const hash = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
  await query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [hash, id]);

  // Log out every other session, then hand back a fresh one for this device.
  await revokeAllTokens(id);
  return { tokens: await issueTokens(user) };
}

export async function setAvatar(id, file) {
  if (!file) throw badRequest('NO_FILE', 'Attach an image in the "avatar" form field');
  if (!hasValidImageSignature(file.path)) {
    await discard(file.path);
    throw badRequest('INVALID_FILE_TYPE', 'File content is not a valid JPEG, PNG or WebP image');
  }

  const { rows: old } = await query('SELECT avatar_url FROM users WHERE id = $1', [id]);
  if (!old[0]) {
    await discard(file.path);
    throw notFound('USER_NOT_FOUND', 'User not found');
  }

  const stored = `/uploads/avatars/${file.filename}`;
  const { rows } = await query(
    'UPDATE users SET avatar_url = $1, updated_at = now() WHERE id = $2 RETURNING *',
    [stored, id],
  );
  removeAvatarFile(old[0].avatar_url);
  return toUser(rows[0]);
}

export async function removeAvatar(id) {
  const { rows: old } = await query('SELECT avatar_url FROM users WHERE id = $1', [id]);
  if (!old[0]) throw notFound('USER_NOT_FOUND', 'User not found');
  const { rows } = await query(
    'UPDATE users SET avatar_url = NULL, updated_at = now() WHERE id = $1 RETURNING *',
    [id],
  );
  removeAvatarFile(old[0].avatar_url);
  return toUser(rows[0]);
}

// ---- used by other services through /internal ----

export async function lookupByEmail(email) {
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  if (!rows[0]) throw notFound('USER_NOT_FOUND', 'No user with this email');
  return rows[0];
}

export async function findByIds(ids) {
  const { rows } = await query('SELECT * FROM users WHERE id = ANY($1::uuid[])', [ids]);
  return rows;
}
