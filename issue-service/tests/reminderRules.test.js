import test from 'node:test';
import assert from 'node:assert/strict';
import { isTimeZone, reminderEvent, todayIn } from '../src/domain/reminderRules.js';

test('today depends on the time zone', () => {
  const now = new Date('2026-12-31T22:30:00Z');
  assert.equal(todayIn('UTC', now), '2026-12-31');
  assert.equal(todayIn('Asia/Hebron', now), '2027-01-01');
  assert.equal(todayIn('America/Los_Angeles', now), '2026-12-31');
});

test('only real time zones are accepted', () => {
  assert.equal(isTimeZone('Asia/Hebron'), true);
  assert.equal(isTimeZone('Mars/Olympus'), false);
});

test('each kind of reminder has its own event, with ids only', () => {
  const row = { id: 'i', key: 'WEB-1', project_id: 'p', assignee_id: 'u', due_date: '2026-12-31' };
  const payload = { issueKey: 'WEB-1', projectId: 'p', assigneeId: 'u', dueDate: '2026-12-31' };
  assert.deepEqual(reminderEvent({ ...row, kind: 'DUE_TOMORROW' }), { event: 'issue.due_tomorrow', payload });
  assert.deepEqual(reminderEvent({ ...row, kind: 'OVERDUE' }), { event: 'issue.overdue', payload });
});
