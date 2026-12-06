import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, formatDay, toDayString } from '../src/lib/dates.js';

test('addDays crosses month and year ends', () => {
  assert.equal(addDays('2026-12-28', 13), '2027-01-10');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('toDayString uses the local calendar day', () => {
  assert.equal(toDayString(new Date(2026, 11, 1, 23, 59)), '2026-12-01');
});

test('formatDay does not shift the day with the time zone', () => {
  assert.match(formatDay('2026-12-01', 'en-GB'), /1 Dec 2026/);
  assert.equal(formatDay('', 'en-GB'), '');
});
