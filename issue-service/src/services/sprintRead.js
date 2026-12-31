import { query } from '../db/pool.js';
import { isOverdue } from '../domain/sprintRules.js';
import { clientToday } from '../utils/clientDay.js';

// Dates leave the database as plain strings (no time zone shifts), counts cover top-level issues only.
export const SPRINT_SELECT = `
  SELECT s.id, s.project_id, s.name, s.goal, s.status, s.extended_count, s.completed_count, s.unfinished_count,
         s.started_at, s.completed_at, s.created_at,
         to_char(s.start_date, 'YYYY-MM-DD') AS start_date, to_char(s.end_date, 'YYYY-MM-DD') AS end_date,
         (SELECT COUNT(*)::int FROM issues i WHERE i.sprint_id = s.id AND i.parent_id IS NULL) AS issue_count,
         (SELECT COUNT(*)::int FROM issues i WHERE i.sprint_id = s.id AND i.parent_id IS NULL AND i.status_category = 'DONE') AS done_count
  FROM sprints s`;

export function mapSprint(r, today = clientToday()) {
  return {
    id: r.id,
    projectId: r.project_id,
    name: r.name,
    goal: r.goal,
    status: r.status,
    startDate: r.start_date,
    endDate: r.end_date,
    overdue: isOverdue(r, today),
    extended: r.extended_count > 0,
    extendedCount: r.extended_count,
    issueCount: r.issue_count,
    doneCount: r.done_count,
    completedCount: r.completed_count,
    unfinishedCount: r.unfinished_count,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    createdAt: r.created_at,
  };
}


export const presentSprint = async (projectId, sprintId) => {
  const { rows } = await query(`${SPRINT_SELECT} WHERE s.id = $1 AND s.project_id = $2`, [sprintId, projectId]);
  return mapSprint(rows[0]);
};

export async function getActiveSprint(projectId) {
  const { rows } = await query(`${SPRINT_SELECT} WHERE s.project_id = $1 AND s.status = 'ACTIVE'`, [projectId]);
  return rows[0] ? mapSprint(rows[0]) : null;
}
