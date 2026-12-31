/*
 * Smart priority: one number (10 to 100) from the priority and the time left to the deadline (pure logic).
 *
 *   score = priority points + time points
 *   priority: High 40, Medium 25, Low 10
 *   time    : no due date 0
 *             due today 45, and 3 less for every day further away (0 from 15 days on)
 *             overdue 50, and 1 more for every day late, at most 60
 *
 * So a Low issue due today (55) comes before a High one without a deadline (40), and a High issue due
 * tomorrow (82) before a Low one that is a day late (61). Finished issues have no score.
 *
 * The same formula exists twice: in JavaScript for the number the client shows, in SQL for sorting.
 * Both read the constants below; change them only here.
 */
export const PRIORITY_POINTS = { HIGH: 40, MEDIUM: 25, LOW: 10 };
export const OVERDUE_POINTS = 50;
export const OVERDUE_EXTRA_MAX = 10;
export const DUE_TODAY_POINTS = 45;
export const POINTS_PER_DAY = 3;

const toDay = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));

export function timePoints(dueDate, today) {
  if (!dueDate) return 0;
  const left = Math.round((toDay(dueDate) - toDay(today)) / 86_400_000);
  if (left < 0) return OVERDUE_POINTS + Math.min(OVERDUE_EXTRA_MAX, -left);
  return Math.max(0, DUE_TODAY_POINTS - POINTS_PER_DAY * left);
}

/** @returns {{ total, priority, time } | null} null for a finished issue */
export function priorityScore({ priority, dueDate, done = false }, today) {
  if (done) return null;
  const p = PRIORITY_POINTS[priority] ?? 0;
  const time = timePoints(dueDate, today);
  return { total: p + time, priority: p, time };
}

/** The score as SQL over "issues i"; 0 for finished issues, so they sort last. `todayParam` is a placeholder such as "$2". */
export const scoreSql = (todayParam) => {
  const left = `(i.due_date - ${todayParam}::date)`;
  const priority = `CASE i.priority ${Object.entries(PRIORITY_POINTS).map(([k, v]) => `WHEN '${k}' THEN ${v}`).join(' ')} ELSE 0 END`;
  const time = `CASE WHEN i.due_date IS NULL THEN 0 ` +
    `WHEN ${left} < 0 THEN ${OVERDUE_POINTS} + LEAST(${OVERDUE_EXTRA_MAX}, -${left}) ` +
    `ELSE GREATEST(0, ${DUE_TODAY_POINTS} - ${POINTS_PER_DAY} * ${left}) END`;
  return `(CASE WHEN i.status_category = 'DONE' THEN 0 ELSE ${priority} + ${time} END)`;
};
