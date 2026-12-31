import test from 'node:test';
import assert from 'node:assert/strict';
import { buildListFilter, buildOrderBy, DUE_SOON_DAYS, escapeLike } from '../src/domain/issueQuery.js';

const P = '11111111-1111-4111-8111-111111111111';
const U = '22222222-2222-4222-8222-222222222222';
const V = '33333333-3333-4333-8333-333333333333';

test('no filters: project only, subtasks hidden by default', () => {
  const { whereSql, params } = buildListFilter({ projectId: P, userId: U });
  assert.equal(whereSql, 'i.project_id = $1 AND i.parent_id IS NULL');
  assert.deepEqual(params, [P]);
});

test('includeSubtasks removes the parent_id restriction', () => {
  const { whereSql } = buildListFilter({ projectId: P, userId: U, filters: { includeSubtasks: true } });
  assert.equal(whereSql, 'i.project_id = $1');
});

test('different filters are ANDed, values inside one filter are one ANY(...) (OR)', () => {
  const { whereSql, params } = buildListFilter({
    projectId: P,
    userId: U,
    filters: { status: ['TODO', 'IN_PROGRESS'], priority: ['HIGH'] },
  });
  assert.match(whereSql, /i\.status = ANY\(\$2::text\[\]\)/);
  assert.match(whereSql, /i\.priority = ANY\(\$3::text\[\]\)/);
  assert.deepEqual(params, [P, ['TODO', 'IN_PROGRESS'], ['HIGH']]);
});

test('assignee: "me" becomes the caller, "unassigned" becomes IS NULL, both together are an OR', () => {
  const a = buildListFilter({ projectId: P, userId: U, filters: { assignee: ['me'] } });
  assert.match(a.whereSql, /i\.assignee_id = ANY\(\$2::uuid\[\]\)/);
  assert.deepEqual(a.params[1], [U]);

  const b = buildListFilter({ projectId: P, userId: U, filters: { assignee: ['unassigned'] } });
  assert.match(b.whereSql, /\(i\.assignee_id IS NULL\)/);
  assert.equal(b.params.length, 1);

  const c = buildListFilter({ projectId: P, userId: U, filters: { assignee: ['me', V, 'unassigned', 'me'] } });
  assert.match(c.whereSql, /\(i\.assignee_id = ANY\(\$2::uuid\[\]\) OR i\.assignee_id IS NULL\)/);
  assert.deepEqual(c.params[1], [U, V]); // de-duplicated
});

test('search goes through a parameter, with LIKE wildcards escaped', () => {
  const { whereSql, params } = buildListFilter({ projectId: P, userId: U, filters: { search: "100%_x'; DROP TABLE issues;--" } });
  assert.match(whereSql, /\(i\.title ILIKE \$2 OR i\.key ILIKE \$2\)/);
  assert.equal(params[1], "%100\\%\\_x'; DROP TABLE issues;--%");
  assert.ok(!whereSql.includes('DROP'));
  assert.equal(escapeLike('a\\b%c_d'), 'a\\\\b\\%c\\_d');
});

test('type filter uses uuid[]', () => {
  const { whereSql, params } = buildListFilter({ projectId: P, userId: U, filters: { typeIds: [V] } });
  assert.match(whereSql, /i\.type_id = ANY\(\$2::uuid\[\]\)/);
  assert.deepEqual(params[1], [V]);
});

test('ORDER BY only ever uses whitelisted expressions', () => {
  assert.equal(buildOrderBy('created', 'desc'), 'i.created_at DESC, i.number DESC');
  assert.equal(buildOrderBy('key', 'asc'), 'i.number ASC, i.number ASC');
  assert.match(buildOrderBy('priority', 'desc'), /^CASE i\.priority WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 1 ELSE 0 END DESC/);
  assert.equal(buildOrderBy('1; DROP TABLE issues', 'sideways'), 'i.created_at DESC, i.number DESC'); // unknown -> safe default
});

test('status sort: by category, then the workflow order of the statuses', () => {
  assert.match(buildOrderBy('status', 'asc'), /^CASE i\.status_category WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END ASC, i\.number ASC$/);
  assert.equal(
    buildOrderBy('status', 'asc', '$5::text[]'),
    "CASE i.status_category WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END ASC, array_position($5::text[], i.status::text) ASC, i.number ASC",
  );
  assert.equal(buildOrderBy('created', 'asc', '$5::text[]'), 'i.created_at ASC, i.number ASC'); // only for sort=status
});

test('status category filter', () => {
  const { whereSql, params } = buildListFilter({ projectId: 'p', userId: 'u', filters: { statusCategory: ['TODO', 'IN_PROGRESS'] } });
  assert.match(whereSql, /i\.status_category = ANY\(\$2::text\[\]\)/);
  assert.deepEqual(params, ['p', ['TODO', 'IN_PROGRESS']]);
});

import { BOARD_COLUMN_LIMIT, boardOrderBy } from '../src/domain/issueQuery.js';

test('board order by column category: open columns show High first, finished ones the latest first', () => {
  assert.ok(BOARD_COLUMN_LIMIT > 0);
  assert.match(boardOrderBy('TODO'), /CASE i\.priority WHEN 'HIGH' THEN 2.* DESC, i\.updated_at DESC/);
  assert.equal(boardOrderBy('IN_PROGRESS'), boardOrderBy('TODO'));
  assert.equal(boardOrderBy('DONE'), 'i.updated_at DESC, i.number DESC');
});

test('deadline filters: overdue and due soon skip finished issues; "none" has no due date', () => {
  const today = '2026-12-31';
  const over = buildListFilter({ projectId: 'p', userId: 'u', filters: { due: 'overdue', today } });
  assert.match(over.whereSql, /i\.due_date < \$2::date AND i\.status_category <> 'DONE'/);
  assert.deepEqual(over.params, ['p', today]);

  const soon = buildListFilter({ projectId: 'p', userId: 'u', filters: { due: 'soon', today } });
  assert.match(soon.whereSql, new RegExp(`i\\.due_date BETWEEN \\$2::date AND \\$2::date \\+ ${DUE_SOON_DAYS} AND i\\.status_category <> 'DONE'`));

  const none = buildListFilter({ projectId: 'p', userId: 'u', filters: { due: 'none', today } });
  assert.match(none.whereSql, /i\.due_date IS NULL/);
  assert.deepEqual(none.params, ['p']); // today is only sent when it is used
});

test('sorting by due date: open work first, issues without a date last, both ways', () => {
  assert.equal(buildOrderBy('due', 'asc'), "(i.status_category = 'DONE') ASC, i.due_date ASC NULLS LAST, i.number ASC");
  assert.equal(buildOrderBy('due', 'desc'), "(i.status_category = 'DONE') ASC, i.due_date DESC NULLS LAST, i.number DESC");
});
