import test from 'node:test';
import assert from 'node:assert/strict';
import { dueState, daysLeft, DUE_SOON_DAYS } from '../src/lib/dueDates.js';

test('dueState sorts a date into the right bucket', () => {
  const today = '2026-12-30';
  assert.equal(dueState(null, today), null);
  assert.equal(dueState('2026-12-29', today), 'overdue');
  assert.equal(dueState('2026-12-30', today), 'today');
  assert.equal(dueState('2026-12-31', today), 'soon');
  assert.equal(dueState('2027-01-02', today), 'soon'); // 3 days, across the new year
  assert.equal(dueState('2027-01-03', today), 'later');
  assert.equal(DUE_SOON_DAYS, 3);
});

test('finished issues are never late', () => {
  assert.equal(dueState('2020-01-01', '2026-12-30', true), 'done');
});

test('daysLeft counts whole days, negative when overdue', () => {
  assert.equal(daysLeft('2026-12-30', '2026-12-30'), 0);
  assert.equal(daysLeft('2027-01-02', '2026-12-30'), 3);
  assert.equal(daysLeft('2026-12-25', '2026-12-30'), -5);
  assert.equal(daysLeft('2026-03-30', '2026-03-28'), 2); // daylight-saving week
});
