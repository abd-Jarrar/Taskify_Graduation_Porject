import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWorkflow, defaultWorkflow, resolveReplacements, slugKey, unreachableKeys } from '../src/domain/workflow.js';

const st = (ref, name, category, extra = {}) => ({ ref, name, category, ...extra });
const code = (fn) => {
  try {
    fn();
  } catch (err) {
    return err.code;
  }
  return null;
};

// Waiting -> Processing | Checking -> Done, Processing -> Cancelled
const sample = () => ({
  statuses: [
    st('w', 'Waiting', 'TODO'),
    st('p', 'Processing', 'IN_PROGRESS'),
    st('c', 'Checking', 'IN_PROGRESS'),
    st('d', 'Done', 'DONE'),
    st('x', 'Cancelled', 'DONE'),
  ],
  start: 'w',
  transitions: [
    { from: 'w', to: 'p' }, { from: 'w', to: 'c' },
    { from: 'p', to: 'd' }, { from: 'c', to: 'd' }, { from: 'p', to: 'x' },
  ],
});

test('the default workflow is To Do, In Progress, Done with every move allowed', () => {
  const wf = buildWorkflow(undefined);
  assert.deepEqual(wf.statuses.map((s) => [s.key, s.category, s.isStart]), [
    ['TODO', 'TODO', true], ['IN_PROGRESS', 'IN_PROGRESS', false], ['DONE', 'DONE', false],
  ]);
  assert.equal(wf.transitions.length, 6);
  assert.equal(defaultWorkflow().transitions.length, 6);
});

test('a custom workflow gets keys from names and keeps only the drawn arrows', () => {
  const wf = buildWorkflow(sample());
  assert.deepEqual(wf.statuses.map((s) => s.key), ['WAITING', 'PROCESSING', 'CHECKING', 'DONE', 'CANCELLED']);
  assert.deepEqual(wf.transitions, [
    { from: 'WAITING', to: 'PROCESSING' }, { from: 'WAITING', to: 'CHECKING' },
    { from: 'PROCESSING', to: 'DONE' }, { from: 'CHECKING', to: 'DONE' }, { from: 'PROCESSING', to: 'CANCELLED' },
  ]);
  assert.equal(wf.statuses.find((s) => s.isStart).key, 'WAITING');
  assert.equal(wf.statuses[0].color, '#6B7280'); // category colour when none is given
});

test('keys: slugs, non-Latin names and collisions with existing keys', () => {
  assert.equal(slugKey('Code review!'), 'CODE_REVIEW');
  assert.equal(slugKey('قيد المراجعة'), 'S');
  const wf = buildWorkflow({
    statuses: [st('TODO', 'Waiting', 'TODO'), st('n1', 'قيد المراجعة', 'IN_PROGRESS'), st('n2', 'To do', 'DONE')],
    start: 'TODO',
    transitions: [{ from: 'TODO', to: 'n1' }, { from: 'n1', to: 'n2' }],
  }, ['TODO', 'DONE', 'S1']);
  // The existing TODO keeps its key though renamed; "To do" cannot take TODO; S1 is taken.
  assert.deepEqual(wf.statuses.map((s) => s.key), ['TODO', 'S2', 'TO_DO']);
  assert.equal(wf.keyOf.get('n2'), 'TO_DO');
});

test('a removed key is never given to a new status', () => {
  const wf = buildWorkflow({
    statuses: [st('a', 'Open', 'TODO'), st('b', 'Done', 'DONE')], start: 'a', transitions: [{ from: 'a', to: 'b' }],
  }, ['DONE']);
  assert.equal(wf.keyOf.get('b'), 'DONE_2');
});

test('rule violations are refused with clear codes', () => {
  const s = sample();
  assert.equal(code(() => buildWorkflow({ ...s, statuses: s.statuses.slice(0, 1) })), 'TOO_FEW_STATUSES');
  assert.equal(code(() => buildWorkflow({ ...s, statuses: Array.from({ length: 13 }, (_, i) => st(`s${i}`, `S ${i}`, 'TODO')) })), 'TOO_MANY_STATUSES');
  assert.equal(code(() => buildWorkflow({ ...s, start: 'd' })), 'INVALID_START_STATUS');
  assert.equal(code(() => buildWorkflow({ ...s, start: 'zzz' })), 'UNKNOWN_STATUS_REF');
  assert.equal(code(() => buildWorkflow({ ...s, statuses: s.statuses.map((x) => ({ ...x, category: x.category === 'DONE' ? 'IN_PROGRESS' : x.category })) })), 'NO_DONE_STATUS');
  assert.equal(code(() => buildWorkflow({ ...s, statuses: [...s.statuses, st('y', 'done', 'DONE')] })), 'DUPLICATE_STATUS_NAME');
  assert.equal(code(() => buildWorkflow({ ...s, statuses: [...s.statuses, st('y', ' ', 'DONE')] })), 'INVALID_STATUS_NAME');
  assert.equal(code(() => buildWorkflow({ ...s, statuses: [...s.statuses, st('y', 'Later', 'MAYBE')] })), 'INVALID_STATUS_CATEGORY');
  assert.equal(code(() => buildWorkflow({ ...s, transitions: [...s.transitions, { from: 'w', to: 'w' }] })), 'SELF_TRANSITION');
  assert.equal(code(() => buildWorkflow({ ...s, transitions: [...s.transitions, { from: 'w', to: 'nope' }] })), 'UNKNOWN_STATUS_REF');
});

test('every status must be reachable from the start status', () => {
  const s = sample();
  const err = (() => {
    try {
      buildWorkflow({ ...s, transitions: s.transitions.filter((t) => t.to !== 'x') });
    } catch (e) {
      return e;
    }
  })();
  assert.equal(err.code, 'UNREACHABLE_STATUS');
  assert.deepEqual(err.details.statuses, ['CANCELLED']);
  assert.deepEqual(unreachableKeys(['A', 'B', 'C'], 'A', [{ from: 'A', to: 'B' }]), ['C']);
});

test('the same arrow twice is kept once', () => {
  const s = sample();
  assert.equal(buildWorkflow({ ...s, transitions: [...s.transitions, { from: 'w', to: 'p' }] }).transitions.length, 5);
});

test('removed statuses need a replacement', () => {
  const built = buildWorkflow({
    statuses: [st('TODO', 'To Do', 'TODO'), st('DONE', 'Done', 'DONE'), st('new', 'Review', 'IN_PROGRESS')],
    start: 'TODO',
    transitions: [{ from: 'TODO', to: 'new' }, { from: 'new', to: 'DONE' }],
  }, ['TODO', 'IN_PROGRESS', 'DONE']);
  assert.equal(code(() => resolveReplacements(['TODO', 'IN_PROGRESS', 'DONE'], built, {})), 'REPLACEMENT_REQUIRED');
  assert.deepEqual(resolveReplacements(['TODO', 'IN_PROGRESS', 'DONE'], built, { IN_PROGRESS: 'new' }), [{ from: 'IN_PROGRESS', to: 'REVIEW' }]);
});
