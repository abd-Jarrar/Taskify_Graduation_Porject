import test from 'node:test';
import assert from 'node:assert/strict';
import { myTasksFilter, myTasksOrderBy, urgencySql } from '../src/domain/myTasks.js';

const USER = '11111111-1111-4111-8111-111111111111';
const PROJECT = '22222222-2222-4222-8222-222222222222';

test('only open issues assigned to the caller', () => {
  const { whereSql, params } = myTasksFilter({ userId: USER, today: '2026-12-31' });
  assert.equal(whereSql, "i.assignee_id = $1 AND i.status_category <> 'DONE'");
  assert.deepEqual(params, [USER, '2026-12-31']);
});

test('an optional project filter adds a parameter, never raw text', () => {
  const { whereSql, params } = myTasksFilter({ userId: USER, today: '2026-12-31', projectId: PROJECT });
  assert.match(whereSql, /i\.project_id = \$3$/);
  assert.deepEqual(params, [USER, '2026-12-31', PROJECT]);
  assert.ok(!whereSql.includes(PROJECT));
});

test('overdue first, then due soon, then High priority, then the earliest date', () => {
  assert.equal(urgencySql('$2'), "CASE WHEN i.due_date < $2::date THEN 0 WHEN i.due_date <= $2::date + 3 THEN 1 ELSE 2 END");
  const order = myTasksOrderBy('$2');
  const parts = ['CASE WHEN i.due_date', "CASE i.priority WHEN 'HIGH'", 'i.due_date ASC NULLS LAST', 'i.updated_at DESC'];
  const at = parts.map((p) => order.indexOf(p));
  assert.ok(at.every((n) => n >= 0), order);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
});
