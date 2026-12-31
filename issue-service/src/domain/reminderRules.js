/*
 * Due date reminders (pure logic). An open issue's assignee is reminded twice at most per due date:
 * the day before ("due tomorrow") and once it is late ("overdue").
 */

/** Today as 'YYYY-MM-DD' in a time zone such as "Asia/Hebron". */
export const todayIn = (timeZone, now = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};

export function isTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Event for one reminder row { key, project_id, assignee_id, due_date, kind }. Ids only, like every event. */
export const reminderEvent = (r) => ({
  event: r.kind === 'OVERDUE' ? 'issue.overdue' : 'issue.due_tomorrow',
  payload: { issueKey: r.key, projectId: r.project_id, assigneeId: r.assignee_id, dueDate: r.due_date },
});
