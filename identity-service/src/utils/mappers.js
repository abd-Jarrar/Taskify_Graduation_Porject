import { config } from '../config.js';

export const avatarUrlOf = (storedPath) =>
  storedPath ? `${config.PUBLIC_BASE_URL}${storedPath}` : null;

// Full view: the owner and admins.
export const toUser = (r) => ({
  id: r.id,
  name: r.name,
  email: r.email,
  avatarUrl: avatarUrlOf(r.avatar_url),
  globalRole: r.global_role,
  isActive: r.is_active,
  createdAt: r.created_at,
});

// Minimal view for other services (never exposes role or hash).
export const toUserSummary = (r) => ({
  id: r.id,
  name: r.name,
  email: r.email,
  avatarUrl: avatarUrlOf(r.avatar_url),
  isActive: r.is_active,
});
