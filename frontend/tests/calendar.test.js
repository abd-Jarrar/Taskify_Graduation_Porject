import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByDay, monthDays, shiftMonth, weekStartOf } from '../src/lib/calendar.js';

test('months move across years', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('the grid covers the whole month in full weeks', () => {
  for (const lang of ['ar', 'en']) {
    for (const month of ['2026-12', '2027-02', '2028-02', '2026-08']) {
      const days = monthDays(month, weekStartOf(lang));
      assert.equal(days.length % 7, 0);
      assert.ok(days.length <= 42);
      assert.equal(new Date(`${days[0]}T00:00:00Z`).getUTCDay(), weekStartOf(lang));
      assert.ok(days.includes(`${month}-01`));
      assert.equal(new Set(days).size, days.length);
      assert.ok(!days.slice(-7).every((d) => !d.startsWith(month)), 'no extra week');
    }
  }
  assert.equal(monthDays('2026-12', 1)[0], '2026-11-30'); // 1 December 2026 is a Tuesday
  assert.equal(monthDays('2026-12', 6)[0], '2026-11-28');
});

test('issues are grouped by due date in their order', () => {
  const map = groupByDay([{ key: 'A', dueDate: '2026-12-01' }, { key: 'B', dueDate: '2026-12-02' }, { key: 'C', dueDate: '2026-12-01' }]);
  assert.deepEqual(map.get('2026-12-01').map((i) => i.key), ['A', 'C']);
});
