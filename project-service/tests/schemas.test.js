import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMemberSchema,
  createProjectSchema,
  listProjectsQuerySchema,
  updateProjectSchema,
} from '../src/validation/schemas.js';

test('create project: key is upper-cased and trimmed, description defaults to empty', () => {
  const r = createProjectSchema.parse({ name: '  Website  ', key: ' prj ' });
  assert.equal(r.name, 'Website');
  assert.equal(r.key, 'PRJ');
  assert.equal(r.description, '');
});

test('create project: bad keys are rejected', () => {
  const base = { name: 'Website' };
  assert.throws(() => createProjectSchema.parse({ ...base, key: 'P' }));
  assert.throws(() => createProjectSchema.parse({ ...base, key: '1ABC' }));
  assert.throws(() => createProjectSchema.parse({ ...base, key: 'AB-C' }));
  assert.throws(() => createProjectSchema.parse({ ...base, key: 'ABCDEFGHIJK' }));
});

test('create project: unknown fields such as createdBy are dropped', () => {
  const r = createProjectSchema.parse({ name: 'Website', key: 'WEB', createdBy: 'evil' });
  assert.equal('createdBy' in r, false);
});

test('update project: needs at least one field; key cannot be changed', () => {
  assert.throws(() => updateProjectSchema.parse({}));
  const r = updateProjectSchema.parse({ name: 'New name', key: 'HACK' });
  assert.equal('key' in r, false);
});

test('add member: email normalised, role must be known', () => {
  const r = addMemberSchema.parse({ email: ' Sara@Example.COM ', role: 'DEVELOPER' });
  assert.equal(r.email, 'sara@example.com');
  assert.throws(() => addMemberSchema.parse({ email: 'sara@example.com', role: 'OWNER' }));
});

test('list projects: defaults and limits', () => {
  const q = listProjectsQuerySchema.parse({});
  assert.equal(q.scope, 'mine');
  assert.equal(q.pageSize, 20);
  assert.throws(() => listProjectsQuerySchema.parse({ pageSize: '1000' }));
});
