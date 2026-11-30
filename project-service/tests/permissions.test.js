import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accessOf,
  canDeleteProject,
  canEditProject,
  canManageMembers,
  canView,
  wouldLeaveNoManager,
} from '../src/domain/permissions.js';

const member = (role) => accessOf({ id: 'u', role: 'MEMBER' }, { role });
const outsider = accessOf({ id: 'u', role: 'MEMBER' }, undefined);
const admin = accessOf({ id: 'a', role: 'ADMIN' }, undefined);

test('who can view', () => {
  assert.equal(canView(member('VIEWER')), true);
  assert.equal(canView(member('DEVELOPER')), true);
  assert.equal(canView(member('MANAGER')), true);
  assert.equal(canView(admin), true);
  assert.equal(canView(outsider), false);
});

test('only a Manager edits project settings; admins do not', () => {
  assert.equal(canEditProject(member('MANAGER')), true);
  assert.equal(canEditProject(member('DEVELOPER')), false);
  assert.equal(canEditProject(member('VIEWER')), false);
  assert.equal(canEditProject(admin), false);
});

test('a Manager or an admin deletes a project', () => {
  assert.equal(canDeleteProject(member('MANAGER')), true);
  assert.equal(canDeleteProject(admin), true);
  assert.equal(canDeleteProject(member('DEVELOPER')), false);
  assert.equal(canDeleteProject(outsider), false);
});

test('a Manager or an admin manages members', () => {
  assert.equal(canManageMembers(member('MANAGER')), true);
  assert.equal(canManageMembers(admin), true);
  assert.equal(canManageMembers(member('DEVELOPER')), false);
  assert.equal(canManageMembers(member('VIEWER')), false);
});

test('the same person can hold different roles in different projects', () => {
  const user = { id: 'u', role: 'MEMBER' };
  assert.equal(canEditProject(accessOf(user, { role: 'MANAGER' })), true);
  assert.equal(canEditProject(accessOf(user, { role: 'DEVELOPER' })), false);
});

test('last-Manager protection', () => {
  const one = [{ user_id: 'm1', role: 'MANAGER' }, { user_id: 'd1', role: 'DEVELOPER' }];
  assert.equal(wouldLeaveNoManager(one, 'm1', null), true); // removing / leaving
  assert.equal(wouldLeaveNoManager(one, 'm1', 'DEVELOPER'), true); // demoting
  assert.equal(wouldLeaveNoManager(one, 'm1', 'MANAGER'), false); // no change
  assert.equal(wouldLeaveNoManager(one, 'd1', null), false); // not a Manager
  assert.equal(wouldLeaveNoManager(one, 'ghost', null), false); // not a member

  const two = [...one, { user_id: 'm2', role: 'MANAGER' }];
  assert.equal(wouldLeaveNoManager(two, 'm1', null), false);
  assert.equal(wouldLeaveNoManager(two, 'm2', 'VIEWER'), false);
});
