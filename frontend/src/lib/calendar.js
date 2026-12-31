/* The month calendar (pure logic). Days are 'YYYY-MM-DD', months 'YYYY-MM'; no time zone can shift them. */
import { addDays } from './dates.js';

/** First day of the week: 6 = Saturday (Arabic), 1 = Monday (English). 0 is Sunday, as in JavaScript. */
export const weekStartOf = (lang) => (lang === 'ar' ? 6 : 1);

export const monthOf = (day) => day.slice(0, 7);

export function shiftMonth(month, n) {
  const d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The full weeks that cover the month: a flat list of days, a multiple of 7. */
export function monthDays(month, weekStart) {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const start = addDays(first, -((weekday(first) - weekStart + 7) % 7));
  const days = [];
  for (let d = start; d <= last || days.length % 7 !== 0; d = addDays(d, 1)) days.push(d);
  return days;
}

/** day -> its issues, in the order they came. */
export function groupByDay(issues) {
  const map = new Map();
  for (const i of issues) {
    if (!map.has(i.dueDate)) map.set(i.dueDate, []);
    map.get(i.dueDate).push(i);
  }
  return map;
}
