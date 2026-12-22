import assert from 'node:assert/strict';
import test from 'node:test';
import { isDone, progressOf, unfinishedCount } from '../src/domain/issueRules.js';
import { canTransition, categoryOf, findStatus, nextStatuses, startStatus, statusOut } from '../src/domain/workflowRules.js';

// Waiting -> Processing | Checking -> Done, Processing -> Cancelled
const st = (key, category, position) => ({ key, name: key[0] + key.slice(1).toLowerCase(), color: '#000000', category, position });
const wf = {
  statuses: [st('WAITING', 'TODO', 0), st('PROCESSING', 'IN_PROGRESS', 1), st('CHECKING', 'IN_PROGRESS', 2), st('DONE', 'DONE', 3), st('CANCELLED', 'DONE', 4)],
  start: 'WAITING',
  transitions: [
    { from: 'WAITING', to: 'PROCESSING' }, { from: 'WAITING', to: 'CHECKING' },
    { from: 'PROCESSING', to: 'DONE' }, { from: 'CHECKING', to: 'DONE' }, { from: 'PROCESSING', to: 'CANCELLED' },
  ],
};

test('a Developer may only follow the arrows leaving the current status', () => {
  assert.deepEqual(nextStatuses(wf, 'WAITING'), ['PROCESSING', 'CHECKING']);
  assert.deepEqual(nextStatuses(wf, 'PROCESSING'), ['DONE', 'CANCELLED']);
  assert.deepEqual(nextStatuses(wf, 'DONE'), []); // no arrows out: a final status
  assert.equal(canTransition(wf, 'WAITING', 'DONE'), false);
  assert.equal(canTransition(wf, 'PROCESSING', 'WAITING'), false); // no arrow back
  assert.equal(canTransition(wf, 'CHECKING', 'DONE'), true);
});

test('a Manager may skip steps, but only to statuses of the workflow', () => {
  const m = { isManager: true };
  assert.deepEqual(nextStatuses(wf, 'WAITING', m), ['PROCESSING', 'CHECKING', 'DONE', 'CANCELLED']);
  assert.equal(canTransition(wf, 'WAITING', 'DONE', m), true);
  assert.equal(canTransition(wf, 'WAITING', 'NOPE', m), false);
  assert.equal(canTransition(wf, 'DONE', 'DONE', m), false);
});

test('lookups', () => {
  assert.equal(startStatus(wf).key, 'WAITING');
  assert.equal(startStatus({ ...wf, start: null }).key, 'WAITING'); // falls back to the first status
  assert.equal(findStatus(wf, 'X'), null);
  assert.equal(categoryOf(wf, 'CANCELLED'), 'DONE');
  assert.equal(categoryOf(wf, 'IN_PROGRESS'), 'IN_PROGRESS'); // a legacy key is its own category
  assert.deepEqual(statusOut(wf.statuses[4]), { key: 'CANCELLED', name: 'Cancelled', color: '#000000', category: 'DONE' });
});

test('finished means the DONE category, so Cancelled counts as finished', () => {
  const kids = [
    { status: 'DONE', status_category: 'DONE' },
    { status: 'CANCELLED', status_category: 'DONE' },
    { status: 'CHECKING', status_category: 'IN_PROGRESS' },
  ];
  assert.deepEqual(progressOf(kids), { total: 3, done: 2 });
  assert.equal(unfinishedCount(kids), 1);
  assert.equal(isDone({ status: 'DONE' }), true); // rows without a category: the key was the category
});
