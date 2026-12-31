/*
 * The project report for a range of UTC days (pure logic).
 * rows = the issues and subtasks created or finished in the range:
 *   { createdDay, completedDay|null, dueDate|null, assigneeId|null, days }   days = creation to completion
 * "Finished" is what the rest of the service means by it: a DONE-category status (Done, Cancelled, ...).
 */
export const MAX_REPORT_DAYS = 366;
export const MAX_REPORT_ROWS = 10000;

const DAY = 86_400_000;
const ms = (d) => Date.parse(`${d}T00:00:00Z`);
export const daysInRange = (from, to) => Math.round((ms(to) - ms(from)) / DAY) + 1;
export const shiftDay = (day, n) => new Date(ms(day) + n * DAY).toISOString().slice(0, 10);

/** true = finished by its due date, false = late, null = no due date or not finished */
export const onTime = (row) => (row.completedDay && row.dueDate ? row.completedDay <= row.dueDate : null);

const round1 = (n) => Math.round(n * 10) / 10;

function outcome(done) {
  const onTimeCount = done.filter((r) => onTime(r) === true).length;
  const late = done.filter((r) => onTime(r) === false).length;
  return {
    completed: done.length,
    onTime: onTimeCount,
    late,
    onTimeRate: onTimeCount + late ? Math.round((onTimeCount / (onTimeCount + late)) * 100) : null, // percent of those with a due date
    averageDays: done.length ? round1(done.reduce((a, r) => a + r.days, 0) / done.length) : null,
  };
}

/** `open` = [{ assigneeId, open, overdue }]: the work people have now, shown next to what they finished. */
export function buildReport(rows, open, { from, to }) {
  const inRange = (day) => Boolean(day) && day >= from && day <= to;
  const done = rows.filter((r) => inRange(r.completedDay));
  const created = rows.filter((r) => inRange(r.createdDay));

  const perDay = Array.from({ length: daysInRange(from, to) }, (_, i) => ({ day: shiftDay(from, i), created: 0, completed: 0 }));
  const at = (day) => perDay[daysInRange(from, day) - 1];
  for (const r of created) at(r.createdDay).created += 1;
  for (const r of done) at(r.completedDay).completed += 1;

  const now = new Map(open.map((o) => [o.assigneeId, o]));
  const ids = [...new Set([...done.map((r) => r.assigneeId), ...now.keys()])];
  const people = ids
    .map((id) => ({
      assigneeId: id, ...outcome(done.filter((r) => r.assigneeId === id)),
      open: now.get(id)?.open ?? 0, overdue: now.get(id)?.overdue ?? 0,
    }))
    .sort((a, b) => (a.assigneeId === null) - (b.assigneeId === null) || b.completed - a.completed || b.open - a.open);

  return {
    summary: {
      created: created.length, ...outcome(done),
      open: open.reduce((a, o) => a + o.open, 0), overdue: open.reduce((a, o) => a + o.overdue, 0),
    },
    perDay,
    people,
  };
}
