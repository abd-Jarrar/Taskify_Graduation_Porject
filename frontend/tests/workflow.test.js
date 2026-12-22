import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStatus, defaultWorkflow, fromServer, hasArrow, nextStatuses, removedKeys, removeStatus, statusOf, toggleArrow, toPayload, unreachable, validateWorkflow,
} from '../src/lib/workflow.js';

const codes = (state) => validateWorkflow(state).map((p) => p.code);

// Waiting -> Processing | Checking -> Done, Processing -> Cancelled
const st = (ref, name, category, x = 0) => ({ ref, name, category, color: '#000000', x, y: 0 });
const sample = () => ({
  statuses: [st('w', 'Waiting', 'TODO'), st('p', 'Processing', 'IN_PROGRESS'), st('c', 'Checking', 'IN_PROGRESS'), st('d', 'Done', 'DONE'), st('x', 'Cancelled', 'DONE')],
  start: 'w',
  transitions: [{ from: 'w', to: 'p' }, { from: 'w', to: 'c' }, { from: 'p', to: 'd' }, { from: 'c', to: 'd' }, { from: 'p', to: 'x' }],
});

test('the default workflow is valid and allows every move', () => {
  const wf = defaultWorkflow();
  assert.deepEqual(codes(wf), []);
  assert.equal(wf.transitions.length, 6);
  assert.deepEqual(toPayload(wf).statuses.map((s) => s.key), ['TODO', 'IN_PROGRESS', 'DONE']);
});

test('the same rules as the server', () => {
  assert.deepEqual(codes(sample()), []);
  const s = sample();
  assert.deepEqual(codes({ ...s, start: 'd' }), ['INVALID_START_STATUS', 'UNREACHABLE_STATUS']); // nothing leaves Done
  assert.deepEqual(codes({ ...s, start: 'gone' }), ['NO_START_STATUS']);
  assert.deepEqual(codes({ ...s, statuses: s.statuses.map((x) => ({ ...x, category: 'TODO' })) }), ['NO_DONE_STATUS']);
  assert.deepEqual(codes({ ...s, statuses: [...s.statuses, st('y', 'DONE ', 'DONE')], transitions: [...s.transitions, { from: 'p', to: 'y' }] }), ['DUPLICATE_STATUS_NAME']);
  assert.deepEqual(codes({ ...s, statuses: [...s.statuses.slice(0, 4), st('x', '', 'DONE')] }), ['INVALID_STATUS_NAME']);
  assert.deepEqual(codes({ ...s, statuses: s.statuses.slice(0, 1), transitions: [] }), ['TOO_FEW_STATUSES', 'NO_DONE_STATUS']);
  const lost = validateWorkflow({ ...s, transitions: s.transitions.filter((t) => t.to !== 'x') });
  assert.deepEqual(lost, [{ code: 'UNREACHABLE_STATUS', names: ['Cancelled'] }]);
});

test('arrows: toggle, no self-arrows, reachability', () => {
  let s = sample();
  assert.equal(hasArrow(s, 'w', 'd'), false);
  s = toggleArrow(s, 'w', 'd');
  assert.equal(hasArrow(s, 'w', 'd'), true);
  s = toggleArrow(s, 'w', 'd');
  assert.equal(hasArrow(s, 'w', 'd'), false);
  assert.equal(toggleArrow(s, 'w', 'w'), s);
  assert.deepEqual(unreachable({ ...s, transitions: [] }), ['p', 'c', 'd', 'x']);
});

test('adding and removing statuses', () => {
  const { state, ref } = addStatus(sample(), { name: 'Review' });
  assert.equal(ref, 'new-1');
  const added = state.statuses.at(-1);
  assert.ok(state.statuses.slice(0, -1).every((o) => o.x !== added.x || o.y !== added.y), 'placed on a free spot');
  const gone = removeStatus(sample(), 'w');
  assert.equal(gone.start, 'p'); // the start moved to the first non-Done status
  assert.ok(gone.transitions.every((t) => t.from !== 'w' && t.to !== 'w'));
});

test('saved workflow: next statuses, lookups and removed keys', () => {
  const saved = {
    statuses: [{ key: 'WAITING', name: 'Waiting', category: 'TODO', color: '#111111', x: 0, y: 0 }, { key: 'DONE', name: 'Done', category: 'DONE', color: '#222222', x: 1, y: 1 }],
    start: 'WAITING',
    transitions: [{ from: 'WAITING', to: 'DONE' }],
  };
  assert.deepEqual(nextStatuses(saved, 'WAITING'), ['DONE']);
  assert.deepEqual(nextStatuses(saved, 'DONE'), []);
  assert.deepEqual(nextStatuses(saved, 'DONE', true), ['WAITING']);
  assert.equal(statusOf(saved, 'DONE').name, 'Done');
  assert.deepEqual(statusOf(saved, 'IN_PROGRESS'), { key: 'IN_PROGRESS', name: null, color: '#2563EB', category: 'IN_PROGRESS' });
  const state = fromServer(saved);
  assert.deepEqual(removedKeys(saved, state), []);
  assert.deepEqual(removedKeys(saved, removeStatus(state, 'DONE')), ['DONE']);
});
