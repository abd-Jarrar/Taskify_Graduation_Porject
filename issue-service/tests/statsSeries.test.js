import test from 'node:test';
import assert from 'node:assert/strict';
import { lastDays } from '../src/domain/statsSeries.js';

test('lastDays gives 14 days oldest first, zero-filled, ending today', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const out = lastDays([{ day: '2026-12-08', n: 3 }, { day: '2026-12-01', n: 2 }], 14, now);
  assert.equal(out.length, 14);
  assert.equal(out[0].day, '2026-11-25');
  assert.equal(out[13].day, '2026-12-08');
  assert.equal(out[13].n, 3);
  assert.equal(out.find((d) => d.day === '2026-12-01').n, 2);
  assert.equal(out.filter((d) => d.n === 0).length, 12);
});
