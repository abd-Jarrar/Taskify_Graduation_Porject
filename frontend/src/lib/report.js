/* Report helpers (pure). */
import { addDays } from './dates.js';

export const MAX_DAILY_COLUMNS = 92;
export const MAX_REPORT_DAYS = 366; // the server's limit too (issue-service/src/domain/reportRules.js)

/** Too many days for one column each: sum them per 7 days, named after the first one. */
export function chartSeries(perDay, key) {
  if (perDay.length <= MAX_DAILY_COLUMNS) return perDay.map((d) => ({ day: d.day, n: d[key] }));
  const out = [];
  perDay.forEach((d, i) => {
    if (i % 7 === 0) out.push({ day: d.day, n: 0 });
    out[out.length - 1].n += d[key];
  });
  return out;
}

/** The last `days` days, `today` included. */
export const lastDays = (today, days) => ({ from: addDays(today, 1 - days), to: today });

/** null when the range can be asked for, else the key of the message to show. */
export function rangeProblem({ from, to }) {
  if (!from || !to) return 'reports.rangeMissing';
  if (to < from) return 'reports.rangeOrder';
  return addDays(from, MAX_REPORT_DAYS - 1) < to ? 'reports.rangeLong' : null;
}

/** 'urgent' | 'high' | 'normal': how strongly a smart priority score is coloured. */
export const scoreLevel = (total) => (total >= 75 ? 'urgent' : total >= 50 ? 'high' : 'normal');
