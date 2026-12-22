/*
 * Dashboard maths (pure, no database). Days are 'YYYY-MM-DD' strings (UTC), like the sprint dates.
 * Story points were dropped from the project, so the burndown counts remaining unfinished issues.
 */
const toMs = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Every day from `start` to `end`, both included. */
export function daysOf(start, end) {
  const out = [];
  for (let ms = toMs(start); ms <= toMs(end); ms += 86_400_000) out.push(fromMs(ms));
  return out;
}

/**
 * Burndown of one sprint.
 * @param {string} start        sprint start day
 * @param {string} end          sprint end day (after an extension: the new one, so the ideal line is recalculated)
 * @param {string} today
 * @param {{id, status}[]} issues       the sprint's top-level issues as they are now (status = its CATEGORY)
 * @param {{issueId, from, to, day}[]} moves   their status moves, oldest first (from/to = CATEGORIES)
 * @returns {{days: {day, ideal, remaining|null}[], total}}
 *  - remaining = issues not in a DONE status at the end of that day (null for days still to come)
 *  - ideal falls in a straight line from `total` on the first day to 0 on the last day
 */
export function buildBurndown({ start, end, today, issues, moves }) {
  const days = daysOf(start, end);
  const total = issues.length;
  const byIssue = new Map(issues.map((i) => [i.id, []]));
  for (const m of moves) byIssue.get(m.issueId)?.push(m);

  // The status an issue had before its first move is that move's "from"; with no moves it never changed.
  const statusAt = (issue, day) => {
    const list = byIssue.get(issue.id);
    if (list.length === 0) return issue.status;
    let status = list[0].from;
    for (const m of list) if (m.day <= day) status = m.to;
    return status;
  };

  const n = days.length;
  return {
    total,
    days: days.map((day, i) => ({
      day,
      ideal: n === 1 ? 0 : Math.round(total * (1 - i / (n - 1)) * 100) / 100,
      remaining: day > today ? null : issues.filter((is) => statusAt(is, day) !== 'DONE').length,
    })),
  };
}

/** Zero-filled counts for a closed set of values, so the chart always shows every bar. */
export function countBy(rows, key, values) {
  const out = Object.fromEntries(values.map((v) => [v, 0]));
  for (const r of rows) if (key(r) in out) out[key(r)] += r.n ?? 1;
  return out;
}
