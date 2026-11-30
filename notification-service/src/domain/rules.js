/*
 * Pure rules: which notifications does an event produce? (No database, no I/O.)
 *
 * Event payloads carry ids only (never names or emails), so messages are short and generic;
 * the client uses `data` (issueKey, projectId, ...) to build links.
 */
const ROLE_LABEL = { MANAGER: 'Manager', DEVELOPER: 'Developer', VIEWER: 'Viewer' };
const STATUS_LABEL = { TODO: 'To Do', IN_PROGRESS: 'In Progress', DONE: 'Done' };

export const label = (map, key) => map[key] ?? String(key);

/** @returns {Array<{userId, type, projectId, message, data}>} */
export function notificationsFor(event, p) {
  switch (event) {
    case 'member.added': {
      if (!p.userId || p.userId === p.addedBy) return [];
      return [{
        userId: p.userId,
        type: 'MEMBER_ADDED',
        projectId: p.projectId ?? null,
        message: `You were added to the project "${p.projectName ?? p.projectKey}" as ${label(ROLE_LABEL, p.role)}`,
        data: { projectId: p.projectId, projectKey: p.projectKey, role: p.role },
      }];
    }
    case 'issue.assigned': {
      if (!p.assigneeId || p.assigneeId === p.assignedBy) return [];
      return [{
        userId: p.assigneeId,
        type: 'ISSUE_ASSIGNED',
        projectId: p.projectId ?? null,
        message: `${p.issueKey} was assigned to you`,
        data: { projectId: p.projectId, issueKey: p.issueKey },
      }];
    }
    case 'issue.status_changed': {
      // Everyone involved except the person who made the change.
      const recipients = [...new Set([p.reporterId, p.assigneeId])].filter((id) => id && id !== p.changedBy);
      return recipients.map((userId) => ({
        userId,
        type: 'ISSUE_STATUS_CHANGED',
        projectId: p.projectId ?? null,
        message: `${p.issueKey} moved from ${label(STATUS_LABEL, p.from)} to ${label(STATUS_LABEL, p.to)}`,
        data: { projectId: p.projectId, issueKey: p.issueKey, from: p.from, to: p.to },
      }));
    }
    default:
      return [];
  }
}

export const HANDLED_EVENTS = ['member.added', 'issue.assigned', 'issue.status_changed', 'project.deleted', 'user.deleted'];
