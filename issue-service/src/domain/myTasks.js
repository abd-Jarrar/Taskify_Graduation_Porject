/*
 * "My tasks": the caller's open issues and subtasks in every project, most urgent first (pure, no database).
 *
 * Order:
 *   1. overdue, then due within DUE_SOON_DAYS (today included), then everything else
 *   2. inside each group: High priority first
 *   3. then the earliest due date (no date last)
 *   4. then the most recently updated
 */
import { DUE_SOON_DAYS, SORTS } from './issueQuery.js';

export const MY_TASKS_LIMIT = 200;

/** SQL for the urgency group: 0 overdue, 1 due soon, 2 the rest. `todayParam` is a placeholder such as "$2". */
export const urgencySql = (todayParam) =>
  `CASE WHEN i.due_date < ${todayParam}::date THEN 0 ` +
  `WHEN i.due_date <= ${todayParam}::date + ${DUE_SOON_DAYS} THEN 1 ELSE 2 END`;

export const myTasksOrderBy = (todayParam) =>
  `${urgencySql(todayParam)} ASC, ${SORTS.priority} DESC, i.due_date ASC NULLS LAST, i.updated_at DESC, i.key ASC`;

/**
 * WHERE clause and parameters: $1 is the user, then the optional project filter.
 * Only open work counts: a DONE-category status (Done, Cancelled, ...) is finished.
 * Today is not part of the filter; the caller adds it as the next parameter for myTasksOrderBy.
 */
export function myTasksFilter({ userId, projectId }) {
  const params = [userId];
  const where = ['i.assignee_id = $1', "i.status_category <> 'DONE'"];
  if (projectId) {
    params.push(projectId);
    where.push(`i.project_id = $${params.length}`);
  }
  return { whereSql: where.join(' AND '), params };
}
