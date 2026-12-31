import test from 'node:test';
import assert from 'node:assert/strict';
import { groupTasks, taskGroup, nameProjects } from '../src/lib/myTasks.js';

const today = '2026-12-31';
const task = (key, dueDate, extra = {}) => ({ key, dueDate, statusCategory: 'TODO', projectId: 'p1', projectKey: 'WEB', ...extra });

test('a task goes to overdue, due soon or the rest', () => {
  assert.equal(taskGroup(task('A', '2026-12-30'), today), 'overdue');
  assert.equal(taskGroup(task('B', today), today), 'soon');
  assert.equal(taskGroup(task('C', '2027-01-03'), today), 'soon');
  assert.equal(taskGroup(task('D', '2027-01-04'), today), 'rest');
  assert.equal(taskGroup(task('E', null), today), 'rest');
});

test('groups keep the server order and leave out empty ones', () => {
  const groups = groupTasks([task('A', null), task('B', '2026-12-01'), task('C', null), task('D', '2026-12-20')], today);
  assert.deepEqual(groups.map((g) => g.id), ['overdue', 'rest']);
  assert.deepEqual(groups[0].tasks.map((x) => x.key), ['B', 'D']);
  assert.deepEqual(groups[1].tasks.map((x) => x.key), ['A', 'C']);
  assert.deepEqual(groupTasks([], today), []);
});

test('projects get their names and are sorted by them', () => {
  const list = [{ id: 'p1', key: 'WEB', count: 2 }, { id: 'p2', key: 'APP', count: 1 }, { id: 'p3', key: 'OPS', count: 4 }];
  const names = new Map([['p1', 'Website'], ['p2', 'Mobile']]);
  assert.deepEqual(nameProjects(list, names), [
    { id: 'p2', key: 'APP', count: 1, name: 'Mobile' }, { id: 'p3', key: 'OPS', count: 4, name: 'OPS' }, { id: 'p1', key: 'WEB', count: 2, name: 'Website' },
  ]);
});
