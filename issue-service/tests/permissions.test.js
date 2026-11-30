import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accessOf,
  canAssign,
  canChangeStatus,
  canCreateIssue,
  canDeleteIssue,
  canEditIssue,
  canView,
  permissionsFor,
} from '../src/domain/permissions.js';

const asRole = (role, userRole = 'MEMBER') => accessOf({ id: 'u1', role: userRole }, { isMember: true, role });
const outsider = accessOf({ id: 'u1', role: 'MEMBER' }, { isMember: false, role: null });
const admin = accessOf({ id: 'a1', role: 'ADMIN' }, { isMember: false, role: null });
const adminManager = asRole('MANAGER', 'ADMIN');

test('who can view: members and admins, never outsiders', () => {
  for (const r of ['MANAGER', 'DEVELOPER', 'VIEWER']) assert.equal(canView(asRole(r)), true);
  assert.equal(canView(admin), true);
  assert.equal(canView(outsider), false);
});

test('only Manager and Developer create issues; Viewers and non-member admins cannot', () => {
  assert.equal(canCreateIssue(asRole('MANAGER')), true);
  assert.equal(canCreateIssue(asRole('DEVELOPER')), true);
  assert.equal(canCreateIssue(asRole('VIEWER')), false);
  assert.equal(canCreateIssue(admin), false);
});

test('only a Manager edits, assigns and deletes', () => {
  for (const fn of [canEditIssue, canAssign, canDeleteIssue]) {
    assert.equal(fn(asRole('MANAGER')), true);
    assert.equal(fn(asRole('DEVELOPER')), false);
    assert.equal(fn(asRole('VIEWER')), false);
    assert.equal(fn(admin), false);
  }
});

test('an admin who is also a Manager of the project has Manager powers', () => {
  assert.equal(canEditIssue(adminManager), true);
  assert.equal(canView(adminManager), true);
});

test('status: Manager moves any card, Developer only their own, Viewer none', () => {
  const mine = { assignee_id: 'u1' };
  const theirs = { assignee_id: 'u2' };
  const unassigned = { assignee_id: null };
  assert.equal(canChangeStatus(asRole('MANAGER'), theirs, 'u1'), true);
  assert.equal(canChangeStatus(asRole('DEVELOPER'), mine, 'u1'), true);
  assert.equal(canChangeStatus(asRole('DEVELOPER'), theirs, 'u1'), false);
  assert.equal(canChangeStatus(asRole('DEVELOPER'), unassigned, 'u1'), false);
  assert.equal(canChangeStatus(asRole('VIEWER'), mine, 'u1'), false);
  assert.equal(canChangeStatus(admin, mine, 'u1'), false);
});

test('permissionsFor: subtasks cannot get subtasks', () => {
  const dev = asRole('DEVELOPER');
  assert.equal(permissionsFor(dev, { assignee_id: null, parent_id: null }, 'u1').canCreateSubtask, true);
  assert.equal(permissionsFor(dev, { assignee_id: null, parent_id: 'p' }, 'u1').canCreateSubtask, false);
  assert.equal(permissionsFor(asRole('VIEWER'), { assignee_id: null, parent_id: null }, 'u1').canCreateSubtask, false);
});

test('a stale or missing membership answer means no access', () => {
  const a = accessOf({ id: 'u1', role: 'MEMBER' }, undefined);
  assert.equal(canView(a), false);
  assert.equal(a.role, null);
});
