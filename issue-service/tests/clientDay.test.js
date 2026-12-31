import test from 'node:test';
import assert from 'node:assert/strict';
import { todayString } from '../src/domain/sprintRules.js';
import { clientDay, clientToday, withClientDay } from '../src/utils/clientDay.js';
import { createIssueSchema } from '../src/validation/schemas.js';

test('the caller may be one day before or after UTC, nothing else', () => {
  assert.equal(clientDay('2027-01-01', '2026-12-31'), '2027-01-01');
  assert.equal(clientDay('2026-12-30', '2026-12-31'), '2026-12-30');
  for (const bad of ['2027-01-02', '2020-01-01', 'today', '', undefined]) assert.equal(clientDay(bad, '2026-12-31'), '2026-12-31');
});

test('requests at the same time keep their own day, also after waiting', async () => {
  const [before, after] = [-1, 1].map((n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10));
  const ask = (day) => new Promise((resolve) => {
    withClientDay({ headers: { 'x-client-day': day } }, {}, async () => {
      await new Promise((r) => setTimeout(r, 5));
      resolve(clientToday());
    });
  });
  assert.deepEqual(await Promise.all([ask(before), ask(after)]), [before, after]);
  assert.equal(clientToday(), todayString()); // outside a request
});

test('year 0 is refused as a due date', () => {
  assert.equal(createIssueSchema.safeParse({ title: 't', dueDate: '0000-01-01' }).success, false);
  assert.equal(createIssueSchema.safeParse({ title: 't', dueDate: '0001-01-01' }).success, true);
});
