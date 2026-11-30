/*
 * Project permissions (pure logic). `user` is the JWT identity { id, role: ADMIN|MEMBER };
 * `membership` is the caller's row in project_members (or undefined).
 *
 *   view project / members / types : any member, or an Admin
 *   edit project settings          : Manager only (Admins do not edit projects)
 *   delete project                 : Manager, or an Admin
 *   manage members                 : Manager, or an Admin (so a project that lost its Manager can be rescued)
 *
 * Non-members who are not Admins get 404, never 403, so project existence is not revealed.
 */
export const ROLES = ['MANAGER', 'DEVELOPER', 'VIEWER'];

export function accessOf(user, membership) {
  return {
    isAdmin: user.role === 'ADMIN',
    role: membership?.role ?? null,
    isMember: Boolean(membership),
  };
}

export const canView = (a) => a.isAdmin || a.isMember;
export const canEditProject = (a) => a.role === 'MANAGER';
export const canDeleteProject = (a) => a.role === 'MANAGER' || a.isAdmin;
export const canManageMembers = (a) => a.role === 'MANAGER' || a.isAdmin;

/**
 * Would changing `targetUserId` to `newRole` (null = remove) leave the project without a Manager?
 * members: [{ user_id, role }] — the project's current members.
 */
export function wouldLeaveNoManager(members, targetUserId, newRole) {
  const target = members.find((m) => m.user_id === targetUserId);
  if (!target || target.role !== 'MANAGER') return false;
  if (newRole === 'MANAGER') return false;
  return members.filter((m) => m.role === 'MANAGER').length <= 1;
}
