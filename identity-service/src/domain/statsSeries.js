/* Small helper for the admin dashboard's per-day charts (pure). */

/** Last `days` UTC days (oldest first) with a zero for days that have no row. rows = [{ day: 'YYYY-MM-DD', n }]. */
export function lastDays(rows, days = 14, now = new Date()) {
  const byDay = new Map(rows.map((r) => [r.day, Number(r.n)]));
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i)).toISOString().slice(0, 10);
    out.push({ day, n: byDay.get(day) ?? 0 });
  }
  return out;
}
