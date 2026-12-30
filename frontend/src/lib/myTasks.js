/*
 * "My tasks" page (pure logic). The server already sends the tasks most urgent first; this splits them
 * into the groups the page shows, keeping that order inside each group.
 */
import { dueState } from './dueDates.js';

export const TASK_GROUPS = ['overdue', 'soon', 'rest'];

/** Which group a task belongs to on the given local day. */
export function taskGroup(task, today) {
  const state = dueState(task.dueDate, today, task.statusCategory === 'DONE');
  if (state === 'overdue') return 'overdue';
  if (state === 'today' || state === 'soon') return 'soon';
  return 'rest';
}

/** [{ id, tasks }] for the non-empty groups, in TASK_GROUPS order. */
export function groupTasks(tasks, today) {
  const byGroup = Object.fromEntries(TASK_GROUPS.map((g) => [g, []]));
  for (const task of tasks) byGroup[taskGroup(task, today)].push(task);
  return TASK_GROUPS.filter((g) => byGroup[g].length).map((id) => ({ id, tasks: byGroup[id] }));
}

/** The projects the tasks come from, for the filter: [{ id, key, name }] sorted by name. */
export function taskProjects(tasks, names = new Map()) {
  const seen = new Map();
  for (const task of tasks) {
    if (!seen.has(task.projectId)) {
      seen.set(task.projectId, { id: task.projectId, key: task.projectKey, name: names.get(task.projectId) ?? task.projectKey });
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}
