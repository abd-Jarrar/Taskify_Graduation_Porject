import { AppError } from '../utils/errors.js';

/*
 * Issue types of a new project (pure logic, no database).
 * - Standalone types (Task, Bug, Story and custom ones) are chosen by the Manager at creation.
 * - Task is mandatory. Bug and Story can be removed. At most MAX_CUSTOM_TYPES custom types.
 * - "Subtask" (child) is added by the system and is reserved, like "Epic" (container, later).
 * - Names are unique per project, case-insensitive. After creation the list is frozen.
 */
export const MAX_CUSTOM_TYPES = 10;

const RESERVED = new Set(['subtask', 'epic']);
const BUILT_IN = [
  { name: 'Task', icon: 'task', color: '#4F7CAC' },
  { name: 'Bug', icon: 'bug', color: '#D1495B' },
  { name: 'Story', icon: 'story', color: '#3E8E5E' },
];
const BUILT_IN_BY_LOWER = new Map(BUILT_IN.map((t) => [t.name.toLowerCase(), t]));
export const SUBTASK_TYPE = { name: 'Subtask', icon: 'subtask', color: '#7A6FA8' };

const DEFAULT_ICON = 'task';
const DEFAULT_COLOR = '#4F7CAC';
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,29}$/u;
const ICON_RE = /^[a-z][a-z0-9-]{0,29}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const bad = (code, message) => new AppError(400, code, message);

export const defaultIssueTypes = () => BUILT_IN.map((t) => ({ ...t }));

/** Validates the requested standalone types and returns the rows to insert (Subtask appended last). */
export function buildIssueTypes(input) {
  const requested = input == null ? defaultIssueTypes() : input;
  if (!Array.isArray(requested)) throw bad('INVALID_ISSUE_TYPES', 'issueTypes must be a list');

  const seen = new Set();
  const rows = [];
  let custom = 0;

  for (const raw of requested) {
    const name = String(raw?.name ?? '').trim().replace(/\s+/g, ' ');
    if (!NAME_RE.test(name)) {
      throw bad('INVALID_TYPE_NAME', `Issue type name "${name}" is not valid (1-30 letters, digits, spaces, - or _)`);
    }
    const lower = name.toLowerCase();
    if (RESERVED.has(lower)) {
      throw bad('RESERVED_TYPE_NAME', `"${name}" is a reserved name; the system manages it`);
    }
    if (seen.has(lower)) throw bad('DUPLICATE_TYPE_NAME', `Issue type "${name}" appears more than once`);
    seen.add(lower);

    const builtIn = BUILT_IN_BY_LOWER.get(lower);
    if (!builtIn) custom += 1;

    const icon = raw.icon ?? builtIn?.icon ?? DEFAULT_ICON;
    if (!ICON_RE.test(icon)) throw bad('INVALID_TYPE_ICON', `Icon "${icon}" is not valid`);
    const color = (raw.color ?? builtIn?.color ?? DEFAULT_COLOR).toUpperCase();
    if (!COLOR_RE.test(color)) throw bad('INVALID_TYPE_COLOR', `Color "${color}" must look like #A1B2C3`);

    rows.push({
      name: builtIn ? builtIn.name : name,
      icon,
      color,
      category: 'STANDALONE',
      isSystem: lower === 'task',
    });
  }

  if (!seen.has('task')) throw bad('MISSING_TASK_TYPE', 'The "Task" issue type is required');
  if (custom > MAX_CUSTOM_TYPES) {
    throw bad('TOO_MANY_CUSTOM_TYPES', `A project can have at most ${MAX_CUSTOM_TYPES} custom issue types`);
  }

  rows.push({ ...SUBTASK_TYPE, category: 'CHILD', isSystem: true });
  return rows.map((r, position) => ({ ...r, position }));
}
