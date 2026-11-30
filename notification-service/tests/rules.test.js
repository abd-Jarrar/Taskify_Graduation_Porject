import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationsFor } from '../src/domain/rules.js';

const A = 'a0000000-0000-4000-8000-000000000001';
const B = 'b0000000-0000-4000-8000-000000000002';
const C = 'c0000000-0000-4000-8000-000000000003';

test('member.added notifies the new member', () => {
  const [n] = notificationsFor('member.added', { projectId: 'p', projectKey: 'WEB', projectName: 'Website', userId: B, role: 'DEVELOPER', addedBy: A });
  assert.equal(n.userId, B);
  assert.equal(n.type, 'MEMBER_ADDED');
  assert.match(n.message, /Website.*Developer/);
});

test('member.added to yourself creates nothing', () => {
  assert.deepEqual(notificationsFor('member.added', { userId: A, addedBy: A, role: 'MANAGER' }), []);
});

test('issue.assigned notifies the assignee, not the assigner', () => {
  const [n] = notificationsFor('issue.assigned', { issueKey: 'WEB-1', projectId: 'p', assigneeId: B, assignedBy: A });
  assert.equal(n.userId, B);
  assert.match(n.message, /WEB-1/);
  assert.deepEqual(notificationsFor('issue.assigned', { issueKey: 'WEB-1', assigneeId: A, assignedBy: A }), []);
});

test('issue.status_changed notifies reporter and assignee except the person who changed it', () => {
  const base = { issueKey: 'WEB-2', projectId: 'p', from: 'TODO', to: 'IN_PROGRESS' };
  const both = notificationsFor('issue.status_changed', { ...base, changedBy: C, reporterId: A, assigneeId: B });
  assert.deepEqual(both.map((n) => n.userId).sort(), [A, B]);
  assert.match(both[0].message, /To Do to In Progress/);

  const self = notificationsFor('issue.status_changed', { ...base, changedBy: B, reporterId: A, assigneeId: B });
  assert.deepEqual(self.map((n) => n.userId), [A]);

  const same = notificationsFor('issue.status_changed', { ...base, changedBy: C, reporterId: A, assigneeId: A });
  assert.equal(same.length, 1); // one person, one notification

  assert.deepEqual(notificationsFor('issue.status_changed', { ...base, changedBy: A, reporterId: A, assigneeId: null }), []);
});

test('unknown events create nothing', () => {
  assert.deepEqual(notificationsFor('something.else', {}), []);
});
