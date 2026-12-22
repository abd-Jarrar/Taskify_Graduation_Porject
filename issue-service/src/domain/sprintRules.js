import { isDone } from './issueRules.js';

/*
 * Sprint rules (pure logic, no database). Dates are 'YYYY-MM-DD' strings, compared as text
 * (that order equals calendar order), so no time zone can shift a day.
 */
// Used only until the real value (system setting maxSprintDays) could be read once from Identity.
export const DEFAULT_MAX_SPRINT_DAYS = 28;

const toDay = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const daysBetween = (from, to) => Math.round((toDay(to) - toDay(from)) / 86_400_000);
export const todayString = (now = new Date()) => now.toISOString().slice(0, 10);

/** @returns {string|null} an error message, or null when the dates are fine for a new or planned sprint */
export function checkDates(start, end, maxDays = DEFAULT_MAX_SPRINT_DAYS) {
  if (end < start) return 'The end date cannot be before the start date';
  if (daysBetween(start, end) + 1 > maxDays) return `A sprint can last at most ${maxDays} days`;
  return null;
}

/** An active sprint whose end date has passed is "overdue": nothing happens automatically, the Manager decides. */
export const isOverdue = (sprint, today) => sprint.status === 'ACTIVE' && sprint.end_date < today;

/** @returns {{code, message}|null} */
export function checkExtend(sprint, newEnd, today) {
  if (sprint.status !== 'ACTIVE') return { code: 'SPRINT_NOT_ACTIVE', message: 'Only an active sprint can be extended' };
  if (newEnd <= sprint.end_date) return { code: 'INVALID_EXTENSION', message: 'The new end date must be later than the current end date' };
  if (newEnd < today) return { code: 'INVALID_EXTENSION', message: 'The new end date cannot be in the past' };
  return null;
}

/** Splits top-level issues for the completion summary: Done ones stay as history, the rest return to the backlog. */
export function splitByStatus(parents) {
  const done = parents.filter(isDone);
  return { done: done.length, unfinished: parents.length - done.length };
}
