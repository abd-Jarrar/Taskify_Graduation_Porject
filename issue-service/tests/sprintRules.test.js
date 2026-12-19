import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageSprints, accessOf } from '../src/domain/permissions.js';
import { buildListFilter, buildOrderBy } from '../src/domain/issueQuery.js';
import { checkDates, checkExtend, daysBetween, isOverdue, splitByStatus } from '../src/domain/sprintRules.js';

test('daysBetween counts calendar days across month ends', () => {
  assert.equal(daysBetween('2026-11-24', '2026-12-08'), 14);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('dates: end before start and too long sprints are rejected', () => {
  assert.equal(checkDates('2026-12-01', '2026-12-14'), null);
  assert.equal(checkDates('2026-12-01', '2026-12-01'), null);
  assert.match(checkDates('2026-12-05', '2026-12-01'), /before/);
  assert.match(checkDates('2026-12-01', '2027-02-01'), /at most/);
});

test('dates: the limit set by the admin is used, counting both the first and the last day', () => {
  assert.equal(checkDates('2026-12-01', '2026-12-07', 7), null);
  assert.match(checkDates('2026-12-01', '2026-12-08', 7), /at most 7 days/);
  assert.equal(checkDates('2026-12-01', '2027-01-29', 60), null);
});

test('overdue only for an active sprint past its end date (the end day itself is not overdue)', () => {
  const s = (status, end_date) => ({ status, end_date });
  assert.equal(isOverdue(s('ACTIVE', '2026-12-01'), '2026-12-02'), true);
  assert.equal(isOverdue(s('ACTIVE', '2026-12-01'), '2026-12-01'), false);
  assert.equal(isOverdue(s('PLANNED', '2026-11-01'), '2026-12-02'), false);
  assert.equal(isOverdue(s('COMPLETED', '2026-11-01'), '2026-12-02'), false);
});

test('extend: only active, later than the current end, not in the past', () => {
  const active = { status: 'ACTIVE', end_date: '2026-12-08' };
  assert.equal(checkExtend(active, '2026-12-12', '2026-12-09'), null);
  assert.equal(checkExtend({ ...active, status: 'PLANNED' }, '2026-12-12', '2026-12-01').code, 'SPRINT_NOT_ACTIVE');
  assert.equal(checkExtend(active, '2026-12-08', '2026-12-01').code, 'INVALID_EXTENSION');
  assert.equal(checkExtend(active, '2026-12-05', '2026-12-01').code, 'INVALID_EXTENSION');
  // overdue sprint: a new end date in the past is still refused
  assert.equal(checkExtend(active, '2026-12-10', '2026-12-20').code, 'INVALID_EXTENSION');
});

test('splitByStatus counts done and unfinished top-level issues', () => {
  assert.deepEqual(splitByStatus([{ status: 'DONE' }, { status: 'TODO' }, { status: 'IN_PROGRESS' }]), { done: 1, unfinished: 2 });
});

test('only a Manager manages sprints', () => {
  const as = (role, userRole = 'MEMBER') => accessOf({ id: 'u', role: userRole }, { isMember: true, role });
  assert.equal(canManageSprints(as('MANAGER')), true);
  assert.equal(canManageSprints(as('DEVELOPER')), false);
  assert.equal(canManageSprints(accessOf({ id: 'a', role: 'ADMIN' }, { isMember: false })), false);
});

test('list filter: sprint=none is the backlog, a uuid is one sprint; backlog sort is priority then oldest', () => {
  const none = buildListFilter({ projectId: 'p', userId: 'u', filters: { sprint: 'none' } });
  assert.match(none.whereSql, /i\.sprint_id IS NULL/);
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const one = buildListFilter({ projectId: 'p', userId: 'u', filters: { sprint: id } });
  assert.match(one.whereSql, /i\.sprint_id = \$2::uuid/);
  assert.deepEqual(one.params, ['p', id]);
  assert.match(buildOrderBy('backlog'), /created_at ASC/);
});
