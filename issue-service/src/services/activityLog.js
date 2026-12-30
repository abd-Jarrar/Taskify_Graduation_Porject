/*
 * Writing to the activity log. Always called with the transaction client of the action it records,
 * so the log can never disagree with what really happened.
 */
export const ACTIONS = [
  'ISSUE_CREATED', 'ISSUE_UPDATED', 'ISSUE_ASSIGNED', 'STATUS_CHANGED', 'ISSUE_DELETED', 'ISSUE_SPRINT_CHANGED',
  'SPRINT_CREATED', 'SPRINT_UPDATED', 'SPRINT_DELETED', 'SPRINT_STARTED', 'SPRINT_COMPLETED', 'SPRINT_EXTENDED',
  'MEMBER_ADDED', 'MEMBER_REMOVED', 'WORKFLOW_UPDATED',
];

/**
 * @param client  a pg client (inside a transaction) or the pool
 * @param entry   { projectId, actorId, action, issue?: {id, key}, sprint?: {id, name}, details?, sourceEventId? }
 */
export async function logActivity(client, entry) {
  const { projectId, actorId, action, issue, sprint, details = {}, sourceEventId = null, at = null } = entry;
  await client.query(
    `INSERT INTO activity (project_id, issue_id, issue_key, sprint_id, sprint_name, actor_id, action, details, source_event_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, COALESCE($10::timestamptz, now()))
     ON CONFLICT (source_event_id) DO NOTHING`,
    [projectId, issue?.id ?? null, issue?.key ?? null, sprint?.id ?? null, sprint?.name ?? null, actorId, action, JSON.stringify(details), sourceEventId, at],
  );
}

/** What changed in an issue edit: only fields that really differ. Long text is recorded as "changed", not copied. */
export function diffIssue(before, body, { assigneeId } = {}) {
  const changes = {};
  if (body.title !== undefined && body.title !== before.title) changes.title = { from: before.title, to: body.title };
  if (body.priority !== undefined && body.priority !== before.priority) changes.priority = { from: before.priority, to: body.priority };
  if (body.description !== undefined && body.description !== before.description) changes.description = true;
  if (body.dueDate !== undefined && (body.dueDate ?? null) !== (before.due_date ?? null)) {
    changes.dueDate = { from: before.due_date ?? null, to: body.dueDate ?? null };
  }
  if (body.typeId !== undefined && body.typeId !== before.type_id) changes.type = true;
  const assigneeChanged = assigneeId !== undefined && (assigneeId ?? null) !== (before.assignee_id ?? null);
  return { changes, assigneeChanged };
}
