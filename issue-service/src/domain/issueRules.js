import { AppError } from '../utils/errors.js';

/*
 * Pure issue and subtask rules. `types` are the project's issue types as returned by the
 * Project Service: { id, name, category: STANDALONE|CHILD|CONTAINER, ... }.
 */
const bad = (code, message, details) => new AppError(400, code, message, details);

export const DEFAULT_TYPE_NAME = 'Task';

export function defaultType(types) {
  const t = types.find((x) => x.category === 'STANDALONE' && x.name === DEFAULT_TYPE_NAME);
  if (!t) throw bad('NO_DEFAULT_TYPE', 'The project has no "Task" issue type');
  return t;
}

export function subtaskType(types) {
  const t = types.find((x) => x.category === 'CHILD');
  if (!t) throw bad('NO_SUBTASK_TYPE', 'The project has no "Subtask" issue type');
  return t;
}

/** A top-level issue must use one of the project's standalone types (not Subtask, not Epic). */
export function assertStandaloneType(types, typeId) {
  const t = types.find((x) => x.id === typeId);
  if (!t) throw bad('INVALID_TYPE', 'This issue type does not belong to the project');
  if (t.category !== 'STANDALONE') {
    throw bad('INVALID_TYPE', `"${t.name}" cannot be chosen directly; pick a standalone type`);
  }
  return t;
}

/**
 * A subtask needs a parent that is itself a top-level issue of a standalone type
 * (one level only, same project: the parent is always loaded from the same project).
 */
export function assertCanBeParent(parent, types) {
  if (parent.parent_id != null) {
    throw bad('SUBTASK_OF_SUBTASK', 'A subtask cannot have subtasks (one level only)');
  }
  const type = types.find((x) => x.id === parent.type_id);
  if (!type || type.category !== 'STANDALONE') {
    throw bad('INVALID_PARENT_TYPE', 'Only issues of a standalone type can have subtasks');
  }
}

/** Subtasks keep the fixed Subtask type; a top-level issue can never become a subtask. */
export function assertTypeChangeAllowed(issue) {
  if (issue.parent_id != null) {
    throw bad('SUBTASK_TYPE_FIXED', 'The type of a subtask cannot be changed');
  }
}

/** Finished = its status is in the DONE category (Done, Cancelled, ...). Old rows without a category used the key. */
export const isDone = (issue) => (issue.status_category ?? issue.status) === 'DONE';

export const progressOf = (children) => ({
  total: children.length,
  done: children.filter(isDone).length,
});

export const unfinishedCount = (children) => children.filter((c) => !isDone(c)).length;

export const formatKey = (projectKey, number) => `${projectKey}-${number}`;
