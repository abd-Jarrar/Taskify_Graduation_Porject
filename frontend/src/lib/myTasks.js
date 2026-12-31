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

/** The server's projects ({ id, key, count }) with their names (the key when it is unknown), sorted by name. */
export const nameProjects = (projects, names = new Map()) =>
  projects.map((p) => ({ ...p, name: names.get(p.id) ?? p.key })).sort((a, b) => a.name.localeCompare(b.name));
