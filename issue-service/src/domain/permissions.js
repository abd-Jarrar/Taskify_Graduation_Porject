/*
 * Issue permissions (pure logic). `user` is the JWT identity { id, role: ADMIN|MEMBER };
 * `membership` is the Project Service's answer { isMember, role } for that user.
 *
 *   view                : any member, or an Admin (read-only for Admins who are not members)
 *   create issue/subtask: Manager, Developer
 *   edit / assign / delete : Manager
 *   change status       : Manager (any issue) or Developer (only issues assigned to them)
 *   sprints             : everyone who can view reads them; only a Manager creates, edits, starts, completes, extends, moves issues
 *   comment             : Manager, Developer (Viewers and non-member admins only read)
 *   edit a comment      : its author, while still allowed to comment
 *   delete a comment    : its author (while allowed to comment) or any Manager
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
export const canManageSprints = (a) => a.role === 'MANAGER';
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
  canComment: canComment(a),
  canManageSprints: canManageSprints(a),
});

export function canComment(a) {
  return a.role === 'MANAGER' || a.role === 'DEVELOPER';
}
export const canEditComment = (a, comment, userId) => canComment(a) && comment.author_id === userId;
export const canDeleteComment = (a, comment, userId) => a.role === 'MANAGER' || canEditComment(a, comment, userId);

export const commentPermissions = (a, comment, userId) => ({
  canEdit: canEditComment(a, comment, userId),
  canDelete: canDeleteComment(a, comment, userId),
});
