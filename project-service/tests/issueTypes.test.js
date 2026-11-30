import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIssueTypes, MAX_CUSTOM_TYPES } from '../src/domain/issueTypes.js';

const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return null;
};

test('defaults: Task, Bug, Story plus the system Subtask last', () => {
  const rows = buildIssueTypes(undefined);
  assert.deepEqual(rows.map((r) => r.name), ['Task', 'Bug', 'Story', 'Subtask']);
  assert.equal(rows.at(-1).category, 'CHILD');
  assert.equal(rows.at(-1).isSystem, true);
  assert.deepEqual(rows.map((r) => r.position), [0, 1, 2, 3]);
  assert.ok(rows.slice(0, 3).every((r) => r.category === 'STANDALONE'));
});

test('Bug and Story can be removed, Task cannot', () => {
  const rows = buildIssueTypes([{ name: 'Task' }]);
  assert.deepEqual(rows.map((r) => r.name), ['Task', 'Subtask']);
  assert.equal(code(() => buildIssueTypes([{ name: 'Bug' }, { name: 'Story' }])), 'MISSING_TASK_TYPE');
});

test('custom types are accepted and keep their icon and colour (colour upper-cased)', () => {
  const rows = buildIssueTypes([{ name: 'Task' }, { name: 'Spike', icon: 'flask', color: '#aabbcc' }]);
  const spike = rows.find((r) => r.name === 'Spike');
  assert.equal(spike.icon, 'flask');
  assert.equal(spike.color, '#AABBCC');
  assert.equal(spike.category, 'STANDALONE');
});

test('built-in names are normalised regardless of case', () => {
  const rows = buildIssueTypes([{ name: 'task' }, { name: 'BUG' }]);
  assert.deepEqual(rows.map((r) => r.name), ['Task', 'Bug', 'Subtask']);
});

test('Subtask and Epic are reserved (any case)', () => {
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: 'subtask' }])), 'RESERVED_TYPE_NAME');
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: 'EPIC' }])), 'RESERVED_TYPE_NAME');
});

test('names are unique case-insensitively', () => {
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: 'Spike' }, { name: 'spike' }])), 'DUPLICATE_TYPE_NAME');
});

test('at most 10 custom types', () => {
  const custom = (n) => Array.from({ length: n }, (_, i) => ({ name: `Custom ${i + 1}` }));
  assert.equal(buildIssueTypes([{ name: 'Task' }, ...custom(MAX_CUSTOM_TYPES)]).length, 12);
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, ...custom(MAX_CUSTOM_TYPES + 1)])), 'TOO_MANY_CUSTOM_TYPES');
});

test('invalid names, icons and colours are rejected', () => {
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: '' }])), 'INVALID_TYPE_NAME');
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: 'x'.repeat(31) }])), 'INVALID_TYPE_NAME');
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: '<b>' }])), 'INVALID_TYPE_NAME');
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: 'A', icon: 'Bad Icon' }])), 'INVALID_TYPE_ICON');
  assert.equal(code(() => buildIssueTypes([{ name: 'Task' }, { name: 'A', color: 'red' }])), 'INVALID_TYPE_COLOR');
});

test('Arabic and other letters are valid in names', () => {
  const rows = buildIssueTypes([{ name: 'Task' }, { name: 'مهمة بحث' }]);
  assert.ok(rows.some((r) => r.name === 'مهمة بحث'));
});
