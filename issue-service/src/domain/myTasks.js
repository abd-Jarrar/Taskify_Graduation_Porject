/*
 * "My tasks": the caller's open issues and subtasks in every project, most urgent first (pure, no database).
 *
 * Order: the highest smart priority first (domain/priorityScore.js: priority + time left to the deadline),
 * then the earliest due date (no date last), then the most recently updated.
 */
import { scoreSql } from './priorityScore.js';

export const MY_TASKS_LIMIT = 200;

/** `todayParam` is a placeholder such as "$2". */
export const myTasksOrderBy = (todayParam) =>
  `${scoreSql(todayParam)} DESC, i.due_date ASC NULLS LAST, i.updated_at DESC, i.key ASC`;

/**
 * WHERE clause and parameters: $1 is the user, then the optional project and due date (calendar) filters.
 * Only open work counts: a DONE-category status (Done, Cancelled, ...) is finished.
 * Today is not part of the filter; the caller adds it as the next parameter for myTasksOrderBy.
 */
export function myTasksFilter({ userId, projectId, projectIds, dueFrom, dueTo }) {
  const params = [userId];
  const where = ['i.assignee_id = $1', "i.status_category <> 'DONE'"];
  if (projectId) {
    params.push(projectId);
    where.push(`i.project_id = $${params.length}`);
  }
  if (projectIds) { // the ones the caller may see
    params.push(projectIds);
    where.push(`i.project_id = ANY($${params.length}::uuid[])`);
  }
  if (dueFrom) {
    params.push(dueFrom);
    where.push(`i.due_date >= $${params.length}::date`);
  }
  if (dueTo) {
    params.push(dueTo);
    where.push(`i.due_date <= $${params.length}::date`);
  }
  return { whereSql: where.join(' AND '), params };
}
