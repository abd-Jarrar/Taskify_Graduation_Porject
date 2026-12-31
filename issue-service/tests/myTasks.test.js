import test from 'node:test';
import assert from 'node:assert/strict';
import { myTasksFilter, myTasksOrderBy } from '../src/domain/myTasks.js';
import { scoreSql } from '../src/domain/priorityScore.js';

const USER = '11111111-1111-4111-8111-111111111111';
const PROJECT = '22222222-2222-4222-8222-222222222222';

test('only open issues assigned to the caller', () => {
  const { whereSql, params } = myTasksFilter({ userId: USER });
  assert.equal(whereSql, "i.assignee_id = $1 AND i.status_category <> 'DONE'");
  assert.deepEqual(params, [USER]);
});

test('an optional project filter adds a parameter, never raw text', () => {
  const { whereSql, params } = myTasksFilter({ userId: USER, projectId: PROJECT });
  assert.match(whereSql, /i\.project_id = \$2$/);
  assert.deepEqual(params, [USER, PROJECT]);
  assert.ok(!whereSql.includes(PROJECT));
});

test('the calendar range adds two date parameters', () => {
  const { whereSql, params } = myTasksFilter({ userId: USER, projectId: PROJECT, dueFrom: '2026-12-01', dueTo: '2026-12-31' });
  assert.match(whereSql, /i\.due_date >= \$3::date AND i\.due_date <= \$4::date$/);
  assert.deepEqual(params, [USER, PROJECT, '2026-12-01', '2026-12-31']);
});

test('highest smart priority first, then the earliest date', () => {
  assert.equal(myTasksOrderBy('$2'), `${scoreSql('$2')} DESC, i.due_date ASC NULLS LAST, i.updated_at DESC, i.key ASC`);
});
