/*
 * Deadlines (pure logic). Due dates are 'YYYY-MM-DD' days, like sprint dates, compared as text.
 * The server uses the same "due soon" window (issue-service/src/domain/issueQuery.js DUE_SOON_DAYS).
 */
import { addDays } from './dates.js';

export const DUE_SOON_DAYS = 3;

/**
 * How urgent a due date is.
 * @param {string|null} dueDate  'YYYY-MM-DD' or null
 * @param {string} today         'YYYY-MM-DD' in the person's own calendar
 * @param {boolean} done         finished issues (a DONE-category status) are never late
 * @returns {null|'done'|'overdue'|'today'|'soon'|'later'}
 */
export function dueState(dueDate, today, done = false) {
  if (!dueDate) return null;
  if (done) return 'done';
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  if (dueDate <= addDays(today, DUE_SOON_DAYS)) return 'soon';
  return 'later';
}

/** Whole days from `today` to `dueDate` (negative when overdue). */
export function daysLeft(dueDate, today) {
  const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  return Math.round((ms(dueDate) - ms(today)) / 86_400_000);
}
