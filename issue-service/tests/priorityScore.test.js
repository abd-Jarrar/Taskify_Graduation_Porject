import test from 'node:test';
import assert from 'node:assert/strict';
import { priorityScore, scoreSql, timePoints } from '../src/domain/priorityScore.js';

const today = '2026-12-31';

test('time points: nothing without a date, more as it comes closer, most when late', () => {
  assert.equal(timePoints(null, today), 0);
  assert.equal(timePoints('2027-01-15', today), 0); // 15 days
  assert.equal(timePoints('2027-01-14', today), 3);
  assert.equal(timePoints('2027-01-01', today), 42); // tomorrow, across the new year
  assert.equal(timePoints(today, today), 45);
  assert.equal(timePoints('2026-12-30', today), 51);
  assert.equal(timePoints('2020-01-01', today), 60); // capped
});

test('the score adds priority and time and keeps both parts', () => {
  assert.deepEqual(priorityScore({ priority: 'HIGH', dueDate: '2027-01-01' }, today), { total: 82, priority: 40, time: 42 });
  assert.equal(priorityScore({ priority: 'LOW', dueDate: null }, today).total, 10);
  assert.equal(priorityScore({ priority: 'HIGH', dueDate: '2020-01-01' }, today).total, 100);
});

test('a near deadline lifts a Low issue over a High one without a date', () => {
  const low = priorityScore({ priority: 'LOW', dueDate: today }, today).total;
  assert.ok(low > priorityScore({ priority: 'HIGH', dueDate: null }, today).total);
});

test('finished issues have no score and count 0 in SQL', () => {
  assert.equal(priorityScore({ priority: 'HIGH', dueDate: '2020-01-01', done: true }, today), null);
  assert.match(scoreSql('$2'), /^\(CASE WHEN i\.status_category = 'DONE' THEN 0 ELSE /);
});
