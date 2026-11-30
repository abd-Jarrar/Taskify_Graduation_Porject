/*
 * Issue permissions (pure logic). `user` is the JWT identity { id, role: ADMIN|MEMBER };
 * `membership` is the Project Service's answer { isMember, role } for that user.
 *
 *   view                : any member, or an Admin (read-only for Admins who are not members)
 *   create issue/subtask: Manager, Developer
 *   edit / assign / delete : Manager
 *   change status       : Manager (any issue) or Developer (only issues assigned to them)
 *   Viewers can only read.
 *
 * A caller who may not see the project gets 404, never 403, so its existence is not revealed.
 */
export function accessOf(user, membership) {
  return {
    isAdmin: user.role === 'ADMIN',
    isMember: Boolean(membership?.isMember),
    role: membership?.isMember ? membership.role : null,
  };
}

export const canView = (a) => a.isAdmin || a.isMember;
export const canCreateIssue = (a) => a.role === 'MANAGER' || a.role === 'DEVELOPER';
export const canEditIssue = (a) => a.role === 'MANAGER';
export const canAssign = (a) => a.role === 'MANAGER';
export const canDeleteIssue = (a) => a.role === 'MANAGER';
export const canChangeStatus = (a, issue, userId) =>
  a.role === 'MANAGER' || (a.role === 'DEVELOPER' && issue.assignee_id === userId);

/** What the UI may show as enabled for this caller on this issue. */
export const permissionsFor = (a, issue, userId) => ({
  canEdit: canEditIssue(a),
  canAssign: canAssign(a),
  canDelete: canDeleteIssue(a),
  canChangeStatus: canChangeStatus(a, issue, userId),
  canCreateSubtask: canCreateIssue(a) && issue.parent_id == null,
});
