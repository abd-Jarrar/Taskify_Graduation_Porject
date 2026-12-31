import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseWorkload, leastLoaded, loadLevel, suggestAssignments } from '../src/domain/workloadRules.js';

const today = '2026-12-31';
let n = 0;
const issue = (assigneeId, priority = 'MEDIUM', extra = {}) => {
  n += 1;
  return { id: `i${n}`, key: `WEB-${n}`, title: 't', priority, dueDate: null, statusCategory: 'TODO', assigneeId, ...extra };
};
const many = (count, ...args) => Array.from({ length: count }, () => issue(...args));
const team = [
  { userId: 'boss', role: 'MANAGER', active: true }, { userId: 'dev1', role: 'DEVELOPER', active: true },
  { userId: 'dev2', role: 'DEVELOPER', active: true }, { userId: 'viewer', role: 'VIEWER', active: true },
];

test('load levels', () => {
  assert.equal(loadLevel(0, 5), 'AVAILABLE');
  assert.equal(loadLevel(5, 5), 'NORMAL');
  assert.equal(loadLevel(6, 2), 'NORMAL'); // three times the average, but still little work
  assert.equal(loadLevel(9, 6), 'OVERLOADED');
  assert.equal(loadLevel(20, 20), 'OVERLOADED'); // everybody has too much
});

test('analyseWorkload counts per person; viewers do not count in the average', () => {
  const issues = [
    issue('dev1', 'HIGH', { dueDate: '2026-12-30' }), issue('dev1', 'LOW', { dueDate: '2027-01-03', statusCategory: 'IN_PROGRESS' }),
    issue('dev2'), issue(null, 'HIGH'),
  ];
  const { average, people, unassigned } = analyseWorkload(team, issues, today);
  assert.equal(average, 2); // (4 + 2 + 0) / 3
  assert.deepEqual(people.map((p) => p.userId), ['dev1', 'dev2', 'boss']);
  const { open, inProgress, overdue, dueSoon, points } = people[0];
  assert.deepEqual({ open, inProgress, overdue, dueSoon, points }, { open: 2, inProgress: 1, overdue: 1, dueSoon: 1, points: 4 });
  assert.equal(unassigned.points, 3);
});

test('unassigned issues are spread over the least loaded developers, most urgent first', () => {
  const issues = [issue('dev1', 'HIGH'), issue(null, 'LOW'), issue(null, 'HIGH', { dueDate: today }), issue(null, 'MEDIUM')];
  const { people } = analyseWorkload(team, issues, today);
  const s = suggestAssignments(people, issues, today);
  assert.deepEqual(s.map((x) => [x.issue.priority, x.to]), [['HIGH', 'dev2'], ['MEDIUM', 'dev1'], ['LOW', 'dev2']]);
  assert.ok(s.every((x) => x.kind === 'ASSIGN'));
});

test('an overloaded person hands over not started work until the load is fair', () => {
  const issues = [...many(3, 'dev1', 'HIGH', { statusCategory: 'IN_PROGRESS' }), ...many(4, 'dev1', 'MEDIUM')]; // 17 points
  const { people } = analyseWorkload(team, issues, today);
  assert.equal(people[0].level, 'OVERLOADED');
  const s = suggestAssignments(people, issues, today);
  assert.ok(s.length > 0 && s.every((x) => x.kind === 'REBALANCE' && x.from === 'dev1' && x.to === 'dev2'));
  assert.ok(s.every((x) => x.issue.statusCategory === 'TODO'));
  assert.ok(2 * s.length < 17 - 2 * s.length + 2, 'the receiver does not end up with more');
});

test('deactivated people get nothing; a Manager only when there is no developer', () => {
  const people = (list) => analyseWorkload(list, [], today).people;
  assert.equal(leastLoaded(people(team.map((m) => (m.userId === 'dev1' ? { ...m, active: false } : m)))), 'dev2');
  assert.equal(leastLoaded(people([team[0], team[3]])), 'boss');
  assert.equal(leastLoaded(people([team[3]])), null);
  assert.deepEqual(suggestAssignments(people([team[3]]), [issue(null)], today), []);
});
