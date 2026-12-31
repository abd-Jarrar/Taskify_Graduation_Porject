/*
 * One readable sentence for an activity-log entry (pure: translation and date formatting come in as arguments).
 * entry = { action, actor, issueKey, sprint, details } as the server returns it.
 */
const FIELD_KEYS = {
  title: 'activity.field.title', priority: 'activity.field.priority', description: 'activity.field.description', type: 'activity.field.type',
  dueDate: 'activity.field.dueDate',
};

export function activityText(entry, t, day = (d) => d) {
  const d = entry.details ?? {};
  const who = entry.actor?.name || t('comment.unknownUser');
  const name = (u) => u?.name || t('comment.unknownUser');
  const key = entry.issueKey ?? '';
  const sprint = entry.sprint?.name ?? '';
  const status = (s, name) => name ?? t(`status.${s}`); // entries before custom workflows have no name

  switch (entry.action) {
    case 'ISSUE_CREATED':
      return d.parentKey
        ? t('activity.subtaskCreated', { who, key, parent: d.parentKey, title: d.title ?? '' })
        : t('activity.issueCreated', { who, key, title: d.title ?? '' });
    case 'ISSUE_UPDATED': {
      const changes = d.changes ?? {};
      const fields = Object.keys(changes).map((f) => t(FIELD_KEYS[f] ?? f)).join(', ');
      const prio = changes.priority ? ` (${t(`priority.${changes.priority.from}`)} → ${t(`priority.${changes.priority.to}`)})` : '';
      const dueChange = changes.dueDate ? ` (${t('activity.dueChange', { from: changes.dueDate.from ? day(changes.dueDate.from) : t('due.none'), to: changes.dueDate.to ? day(changes.dueDate.to) : t('due.none') })})` : '';
      return `${t('activity.issueUpdated', { who, key, fields })}${prio}${dueChange}`;
    }
    case 'ISSUE_ASSIGNED':
      return d.to ? t('activity.assigned', { who, key, to: name(d.to) }) : t('activity.unassigned', { who, key });
    case 'STATUS_CHANGED':
      return t('activity.statusChanged', { who, key, from: status(d.from, d.fromName), to: status(d.to, d.toName) });
    case 'WORKFLOW_UPDATED':
      return t('activity.workflowUpdated', { who, n: d.moved ?? 0 });
    case 'ISSUE_DELETED':
      return t('activity.issueDeleted', { who, key, title: d.title ?? '' });
    case 'ISSUE_SPRINT_CHANGED':
      if (d.to) return t('activity.movedToSprint', { who, key, sprint: d.to });
      if (d.reason === 'REOPENED') return t('activity.reopenedToBacklog', { who, key, sprint: d.from ?? '' });
      return d.reason === 'SPRINT_COMPLETED'
        ? t('activity.returnedToBacklog', { key, sprint: d.from ?? '' })
        : t('activity.movedToBacklog', { who, key });
    case 'SPRINT_CREATED':
      return t('activity.sprintCreated', { who, sprint });
    case 'SPRINT_UPDATED':
      return t('activity.sprintUpdated', { who, sprint });
    case 'SPRINT_DELETED':
      return t('activity.sprintDeleted', { who, sprint });
    case 'SPRINT_STARTED':
      return t('activity.sprintStarted', { who, sprint });
    case 'SPRINT_COMPLETED':
      return t('activity.sprintCompleted', { who, sprint, done: d.done ?? 0, unfinished: d.unfinished ?? 0 });
    case 'SPRINT_EXTENDED': {
      const base = t('activity.sprintExtended', { who, sprint, from: day(d.from), to: day(d.to) });
      return d.reason ? `${base} (${d.reason})` : base;
    }
    case 'MEMBER_ADDED':
      return t('activity.memberAdded', { who, user: name(d.user), role: t(`role.${d.role}`) });
    case 'MEMBER_REMOVED':
      return d.left ? t('activity.memberLeft', { user: name(d.user) }) : t('activity.memberRemoved', { who, user: name(d.user) });
    default:
      return `${who}: ${entry.action}`;
  }
}
