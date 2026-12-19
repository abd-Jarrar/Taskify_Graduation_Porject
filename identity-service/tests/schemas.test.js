import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adminListUsersQuerySchema,
  auditLogQuerySchema,
  idsQuerySchema,
  registerSchema,
  updateProfileSchema,
  updateSettingsSchema,
} from '../src/validation/schemas.js';

test('register: trims name and lowercases email', () => {
  const r = registerSchema.parse({ name: '  Omar  ', email: '  Omar@Example.COM ', password: 'abcdefg1' });
  assert.equal(r.name, 'Omar');
  assert.equal(r.email, 'omar@example.com');
});

test('register: rejects weak passwords', () => {
  const base = { name: 'Omar', email: 'o@example.com' };
  assert.throws(() => registerSchema.parse({ ...base, password: 'short1' }));
  assert.throws(() => registerSchema.parse({ ...base, password: 'onlyletters' }));
  assert.throws(() => registerSchema.parse({ ...base, password: '12345678' }));
  assert.throws(() => registerSchema.parse({ ...base, password: 'a1'.repeat(40) })); // > 72
});

test('register: drops unknown fields such as globalRole (no mass assignment)', () => {
  const r = registerSchema.parse({
    name: 'Omar',
    email: 'o@example.com',
    password: 'abcdefg1',
    globalRole: 'ADMIN',
  });
  assert.equal('globalRole' in r, false);
});

test('update profile: requires at least one field', () => {
  assert.throws(() => updateProfileSchema.parse({}));
  assert.equal(updateProfileSchema.parse({ name: 'New Name' }).name, 'New Name');
});

test('admin list query: defaults and limits', () => {
  const q = adminListUsersQuerySchema.parse({});
  assert.equal(q.page, 1);
  assert.equal(q.pageSize, 20);
  assert.throws(() => adminListUsersQuerySchema.parse({ pageSize: '1000' }));
});

test('ids query: splits, dedupes and validates uuids', () => {
  const a = '3f2b8c1e-8a5d-4c1e-9b2a-1d2e3f4a5b6c';
  const r = idsQuerySchema.parse({ ids: `${a}, ${a}` });
  assert.deepEqual(r.ids, [a]);
  assert.throws(() => idsQuerySchema.parse({ ids: 'not-a-uuid' }));
});

test('system settings: partial update, limits, and no unknown fields', () => {
  assert.deepEqual(updateSettingsSchema.parse({ systemName: '  Taskify ' }), { systemName: 'Taskify' });
  assert.deepEqual(updateSettingsSchema.parse({ allowRegistration: false, maxSprintDays: 14 }), { allowRegistration: false, maxSprintDays: 14 });
  for (const bad of [{}, { unknown: 1 }, { systemName: ' ' }, { systemName: 'x'.repeat(41) }, { allowRegistration: 'no' }, { maxSprintDays: 0 }, { maxSprintDays: 91 }, { maxSprintDays: 7.5 }]) {
    assert.throws(() => updateSettingsSchema.parse(bad), undefined, JSON.stringify(bad));
  }
});

test('audit log query: defaults, known actions only, uuid actorId', () => {
  const q = auditLogQuerySchema.parse({});
  assert.equal(q.page, 1);
  assert.equal(q.pageSize, 20);
  assert.equal(auditLogQuerySchema.parse({ action: 'USER_DELETED' }).action, 'USER_DELETED');
  assert.throws(() => auditLogQuerySchema.parse({ action: 'DROP_TABLE' }));
  assert.throws(() => auditLogQuerySchema.parse({ actorId: 'nope' }));
  assert.throws(() => auditLogQuerySchema.parse({ pageSize: '500' }));
});
