/*
 * Pure rules: which notifications does an event produce? (No database, no I/O.)
 *
 * Event payloads carry ids only (never names or emails), so messages are short and generic;
 * the client uses `data` (issueKey, projectId, ...) to build links.
 */
const ROLE_LABEL = { MANAGER: 'Manager', DEVELOPER: 'Developer', VIEWER: 'Viewer' };
const STATUS_LABEL = { TODO: 'To Do', IN_PROGRESS: 'In Progress', DONE: 'Done' }; // statuses before custom workflows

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
        // Projects name their own statuses; events from before custom workflows carry only the key.
        message: `${p.issueKey} moved from ${p.fromName ?? label(STATUS_LABEL, p.from)} to ${p.toName ?? label(STATUS_LABEL, p.to)}`,
        data: {
          projectId: p.projectId, issueKey: p.issueKey, from: p.from, to: p.to,
          ...(p.fromName ? { fromName: p.fromName } : {}), ...(p.toName ? { toName: p.toName } : {}),
        },
      }));
    }
    // The Issue Service sends each of these once per assignee and due date.
    case 'issue.due_tomorrow':
    case 'issue.overdue': {
      if (!p.assigneeId) return [];
      const overdue = event === 'issue.overdue';
      return [{
        userId: p.assigneeId,
        type: overdue ? 'ISSUE_OVERDUE' : 'ISSUE_DUE_TOMORROW',
        projectId: p.projectId ?? null,
        message: overdue ? `${p.issueKey} is overdue (it was due on ${p.dueDate})` : `${p.issueKey} is due tomorrow (${p.dueDate})`,
        data: { projectId: p.projectId, issueKey: p.issueKey, dueDate: p.dueDate },
      }];
    }
    case 'comment.created': {
      const mentioned = [...new Set(p.mentionedIds ?? [])].filter((id) => id && id !== p.authorId);
      const out = mentioned.map((userId) => mention(userId, p));
      // The reporter and the assignee hear about every comment, unless they wrote it or were already mentioned.
      const watchers = [...new Set([p.reporterId, p.assigneeId])]
        .filter((id) => id && id !== p.authorId && !mentioned.includes(id));
      for (const userId of watchers) {
        out.push({
          userId,
          type: 'COMMENT_ADDED',
          projectId: p.projectId ?? null,
          message: `New comment on ${p.issueKey}`,
          data: { projectId: p.projectId, issueKey: p.issueKey, commentId: p.commentId },
        });
      }
      return out;
    }
    case 'comment.mention_added':
      return [...new Set(p.mentionedIds ?? [])].filter((id) => id && id !== p.authorId).map((userId) => mention(userId, p));
    default:
      return [];
  }
}

const mention = (userId, p) => ({
  userId,
  type: 'COMMENT_MENTION',
  projectId: p.projectId ?? null,
  message: `You were mentioned in a comment on ${p.issueKey}`,
  data: { projectId: p.projectId, issueKey: p.issueKey, commentId: p.commentId },
});

export const HANDLED_EVENTS = ['member.added', 'issue.assigned', 'issue.status_changed', 'issue.due_tomorrow', 'issue.overdue', 'comment.created', 'comment.mention_added', 'project.deleted', 'user.deleted'];
