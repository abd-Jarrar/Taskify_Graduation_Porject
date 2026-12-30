import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBurndown, countBy, daysOf } from '../src/domain/dashboardRules.js';
import { diffIssue } from '../src/services/activityLog.js';

test('daysOf lists every day, both ends included, across a month end', () => {
  assert.deepEqual(daysOf('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
});

const issues = [
  { id: 'a', status: 'DONE' },
  { id: 'b', status: 'IN_PROGRESS' },
  { id: 'c', status: 'TODO' },
  { id: 'd', status: 'DONE' },
];
// a finished on Dec 2, d finished on Dec 3 then was reopened and finished again on Dec 4, b started on Dec 3
const moves = [
  { issueId: 'a', from: 'TODO', to: 'DONE', day: '2026-12-02' },
  { issueId: 'b', from: 'TODO', to: 'IN_PROGRESS', day: '2026-12-03' },
  { issueId: 'd', from: 'TODO', to: 'DONE', day: '2026-12-03' },
  { issueId: 'd', from: 'DONE', to: 'IN_PROGRESS', day: '2026-12-03' },
  { issueId: 'd', from: 'IN_PROGRESS', to: 'DONE', day: '2026-12-04' },
];

test('burndown counts what is not Done at the end of each day and stops at today', () => {
  const r = buildBurndown({ start: '2026-12-01', end: '2026-12-05', today: '2026-12-04', issues, moves });
  assert.equal(r.total, 4);
  assert.deepEqual(r.days.map((d) => d.remaining), [4, 3, 3, 2, null]);
});

test('ideal line falls straight from the total to zero over the sprint days', () => {
  const r = buildBurndown({ start: '2026-12-01', end: '2026-12-05', today: '2026-12-05', issues, moves });
  assert.deepEqual(r.days.map((d) => d.ideal), [4, 3, 2, 1, 0]);
});

test('after an extension the ideal line is recalculated over the longer sprint', () => {
  const r = buildBurndown({ start: '2026-12-01', end: '2026-12-09', today: '2026-12-02', issues, moves });
  assert.equal(r.days.length, 9);
  assert.equal(r.days[0].ideal, 4);
  assert.equal(r.days[8].ideal, 0);
  assert.equal(r.days[1].ideal, 3.5);
});

test('an issue that never moved keeps its current status on every day', () => {
  const r = buildBurndown({ start: '2026-12-01', end: '2026-12-02', today: '2026-12-02', issues: [{ id: 'x', status: 'DONE' }], moves: [] });
  assert.deepEqual(r.days.map((d) => d.remaining), [0, 0]);
});

test('a one-day sprint and an empty sprint do not break', () => {
  assert.deepEqual(buildBurndown({ start: '2026-12-01', end: '2026-12-01', today: '2026-12-01', issues: [], moves: [] }).days, [{ day: '2026-12-01', ideal: 0, remaining: 0 }]);
});

test('countBy fills missing values with zero', () => {
  assert.deepEqual(countBy([{ s: 'DONE', n: 2 }], (r) => r.s, ['TODO', 'DONE']), { TODO: 0, DONE: 2 });
});

test('diffIssue records only real changes and never copies long text', () => {
  const before = { title: 'Old', priority: 'LOW', description: 'x', type_id: 't1', assignee_id: null };
  const { changes, assigneeChanged } = diffIssue(before, { title: 'Old', priority: 'HIGH', description: 'y' }, { assigneeId: 'u1' });
  assert.deepEqual(changes, { priority: { from: 'LOW', to: 'HIGH' }, description: true });
  assert.equal(assigneeChanged, true);
  assert.equal(diffIssue(before, { title: 'Old' }, {}).assigneeChanged, false);
  assert.equal(diffIssue(before, {}, { assigneeId: null }).assigneeChanged, false);
});

test('diffIssue records due date changes, also setting and clearing one', () => {
  const before = { title: 'T', priority: 'LOW', description: '', type_id: 't', assignee_id: null, due_date: '2026-12-31' };
  assert.deepEqual(diffIssue(before, { dueDate: '2027-01-05' }).changes, { dueDate: { from: '2026-12-31', to: '2027-01-05' } });
  assert.deepEqual(diffIssue(before, { dueDate: null }).changes, { dueDate: { from: '2026-12-31', to: null } });
  assert.deepEqual(diffIssue({ ...before, due_date: null }, { dueDate: '2027-01-05' }).changes, { dueDate: { from: null, to: '2027-01-05' } });
  assert.deepEqual(diffIssue(before, { dueDate: '2026-12-31' }).changes, {}); // same day: no change
});
