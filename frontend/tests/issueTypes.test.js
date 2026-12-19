import test from 'node:test';
import assert from 'node:assert/strict';
import ar from '../src/i18n/ar.js';
import en from '../src/i18n/en.js';
import { buildTypeList, checkTypeName, cleanTypeName, MAX_CUSTOM_TYPES } from '../src/lib/issueTypes.js';

const c = (name) => ({ name, color: '#112233' });

test('a good name is accepted, in English or Arabic', () => {
  for (const n of ['Research', '  UI   design ', 'بحث', 'Tech-debt 2']) assert.equal(checkTypeName(n, []), null, n);
  assert.equal(cleanTypeName('  UI   design '), 'UI design');
});

test('bad, reserved, duplicate and too many names are refused', () => {
  for (const n of ['', '   ', '-x', 'a/b', 'x'.repeat(31)]) assert.equal(checkTypeName(n, []), 'INVALID_TYPE_NAME', n);
  for (const n of ['Epic', 'SUBTASK']) assert.equal(checkTypeName(n, []), 'RESERVED_TYPE_NAME', n);
  for (const n of ['task', 'Bug', 'research']) assert.equal(checkTypeName(n, [c('Research')]), 'DUPLICATE_TYPE_NAME', n);
  const full = Array.from({ length: MAX_CUSTOM_TYPES }, (_, i) => c(`T${i}`));
  assert.equal(checkTypeName('One more', full), 'TOO_MANY_CUSTOM_TYPES');
  assert.equal(checkTypeName('One more', full.slice(1)), null);
});

test('every refusal has a message in both languages', () => {
  for (const code of ['INVALID_TYPE_NAME', 'RESERVED_TYPE_NAME', 'DUPLICATE_TYPE_NAME', 'TOO_MANY_CUSTOM_TYPES']) {
    assert.ok(en[`err.${code}`] && ar[`err.${code}`], code);
  }
});

test('the request always has Task first and only the chosen types', () => {
  assert.deepEqual(buildTypeList({ bug: true, story: true, custom: [] }).map((x) => x.name), ['Task', 'Bug', 'Story']);
  assert.deepEqual(buildTypeList({ bug: false, story: true, custom: [c('Research')] }), [{ name: 'Task' }, { name: 'Story' }, c('Research')]);
});
