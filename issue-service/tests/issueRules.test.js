import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCanBeParent,
  assertStandaloneType,
  assertTypeChangeAllowed,
  defaultType,
  formatKey,
  progressOf,
  subtaskType,
  unfinishedCount,
} from '../src/domain/issueRules.js';

const types = [
  { id: 't-task', name: 'Task', category: 'STANDALONE' },
  { id: 't-bug', name: 'Bug', category: 'STANDALONE' },
  { id: 't-sub', name: 'Subtask', category: 'CHILD' },
  { id: 't-epic', name: 'Epic', category: 'CONTAINER' },
];

const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return null;
};

test('default type is Task; the subtask type is the CHILD one', () => {
  assert.equal(defaultType(types).id, 't-task');
  assert.equal(subtaskType(types).id, 't-sub');
  assert.equal(code(() => defaultType([{ id: 'x', name: 'Bug', category: 'STANDALONE' }])), 'NO_DEFAULT_TYPE');
  assert.equal(code(() => subtaskType([types[0]])), 'NO_SUBTASK_TYPE');
});

test('top-level issues must use a standalone type of the project', () => {
  assert.equal(assertStandaloneType(types, 't-bug').name, 'Bug');
  assert.equal(code(() => assertStandaloneType(types, 't-sub')), 'INVALID_TYPE'); // Subtask cannot be chosen directly
  assert.equal(code(() => assertStandaloneType(types, 't-epic')), 'INVALID_TYPE');
  assert.equal(code(() => assertStandaloneType(types, 'other-project-type')), 'INVALID_TYPE');
});

test('a parent must be a top-level issue of a standalone type (one level only)', () => {
  assert.doesNotThrow(() => assertCanBeParent({ parent_id: null, type_id: 't-task' }, types));
  assert.doesNotThrow(() => assertCanBeParent({ parent_id: null, type_id: 't-bug' }, types));
  assert.equal(code(() => assertCanBeParent({ parent_id: 'p1', type_id: 't-sub' }, types)), 'SUBTASK_OF_SUBTASK');
  assert.equal(code(() => assertCanBeParent({ parent_id: null, type_id: 't-epic' }, types)), 'INVALID_PARENT_TYPE');
  assert.equal(code(() => assertCanBeParent({ parent_id: null, type_id: 'unknown' }, types)), 'INVALID_PARENT_TYPE');
});

test('the type of a subtask is fixed', () => {
  assert.doesNotThrow(() => assertTypeChangeAllowed({ parent_id: null }));
  assert.equal(code(() => assertTypeChangeAllowed({ parent_id: 'p1' })), 'SUBTASK_TYPE_FIXED');
});

test('progress and unfinished counts', () => {
  const kids = [{ status: 'DONE' }, { status: 'TODO' }, { status: 'IN_PROGRESS' }];
  assert.deepEqual(progressOf(kids), { total: 3, done: 1 });
  assert.equal(unfinishedCount(kids), 2);
  assert.deepEqual(progressOf([]), { total: 0, done: 0 });
  assert.equal(unfinishedCount([{ status: 'DONE' }]), 0);
});

test('issue keys', () => {
  assert.equal(formatKey('PRJ', 1), 'PRJ-1');
  assert.equal(formatKey('WEB2', 120), 'WEB2-120');
});
