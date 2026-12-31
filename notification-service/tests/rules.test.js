import test from 'node:test';
import assert from 'node:assert/strict';
import { HANDLED_EVENTS, notificationsFor } from '../src/domain/rules.js';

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

test('issue.status_changed uses the names of the project\'s own statuses', () => {
  const [n] = notificationsFor('issue.status_changed', {
    issueKey: 'WEB-3', projectId: 'p', from: 'WAITING', to: 'CHECKING', fromName: 'Waiting', toName: 'Checking',
    changedBy: C, reporterId: A,
  });
  assert.equal(n.message, 'WEB-3 moved from Waiting to Checking');
  assert.equal(n.data.toName, 'Checking');
});

test('due date reminders go to the assignee, with the date', () => {
  const p = { issueKey: 'WEB-4', projectId: 'p', assigneeId: B, dueDate: '2026-12-31' };
  const [soon] = notificationsFor('issue.due_tomorrow', p);
  assert.deepEqual([soon.userId, soon.type, soon.data.dueDate], [B, 'ISSUE_DUE_TOMORROW', '2026-12-31']);
  const [late] = notificationsFor('issue.overdue', p);
  assert.equal(late.type, 'ISSUE_OVERDUE');
  assert.match(late.message, /WEB-4 is overdue.*2026-12-31/);
  assert.deepEqual(notificationsFor('issue.overdue', { ...p, assigneeId: null }), []);
  assert.ok(HANDLED_EVENTS.includes('issue.due_tomorrow') && HANDLED_EVENTS.includes('issue.overdue'));
});

test('unknown events create nothing', () => {
  assert.deepEqual(notificationsFor('something.else', {}), []);
});

test('comment.created: mentioned people get COMMENT_MENTION, reporter/assignee get COMMENT_ADDED, author gets nothing', () => {
  const out = notificationsFor('comment.created', {
    issueKey: 'WEB-1', projectId: 'p', commentId: 'c', authorId: 'author',
    reporterId: 'reporter', assigneeId: 'dev', mentionedIds: ['dev', 'author', 'other'],
  });
  const byUser = Object.fromEntries(out.map((n) => [n.userId, n.type]));
  assert.deepEqual(byUser, { dev: 'COMMENT_MENTION', other: 'COMMENT_MENTION', reporter: 'COMMENT_ADDED' });
});

test('comment.created: nobody is notified of their own comment and nobody twice', () => {
  const out = notificationsFor('comment.created', {
    issueKey: 'WEB-1', authorId: 'a', reporterId: 'a', assigneeId: 'a', mentionedIds: [],
  });
  assert.deepEqual(out, []);
});

test('comment.mention_added notifies only the newly mentioned', () => {
  const out = notificationsFor('comment.mention_added', { issueKey: 'WEB-1', authorId: 'a', mentionedIds: ['b', 'a'] });
  assert.deepEqual(out.map((n) => [n.userId, n.type]), [['b', 'COMMENT_MENTION']]);
});
