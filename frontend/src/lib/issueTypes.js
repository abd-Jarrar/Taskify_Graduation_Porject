/*
 * Issue types chosen while creating a project (pure logic).
 * The Project Service has the final say (project-service/src/domain/issueTypes.js); these are the same rules,
 * checked early so the person sees the problem before sending. The codes are the backend's codes.
 */
export const MAX_CUSTOM_TYPES = 10;
export const BUILT_IN_TYPES = [
  { name: 'Task', color: '#4F7CAC' }, // always included
  { name: 'Bug', color: '#D1495B' },
  { name: 'Story', color: '#3E8E5E' },
];
/** Offered one after the other, so new types do not all start with the same colour. */
export const TYPE_COLORS = ['#7C3AED', '#C2410C', '#0E7490', '#BE185D', '#4D7C0F', '#1D4ED8', '#A16207', '#0F766E', '#9333EA', '#B91C1C'];

const RESERVED = ['subtask', 'epic'];
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,29}$/u;

export const cleanTypeName = (name) => name.trim().replace(/\s+/g, ' ');

/** @returns {string|null} an error code, or null when `name` can be added to `custom` ([{ name, color }]) */
export function checkTypeName(name, custom) {
  const clean = cleanTypeName(name);
  const lower = clean.toLowerCase();
  if (!NAME_RE.test(clean)) return 'INVALID_TYPE_NAME';
  if (RESERVED.includes(lower)) return 'RESERVED_TYPE_NAME';
  if ([...BUILT_IN_TYPES, ...custom].some((x) => x.name.toLowerCase() === lower)) return 'DUPLICATE_TYPE_NAME';
  if (custom.length >= MAX_CUSTOM_TYPES) return 'TOO_MANY_CUSTOM_TYPES';
  return null;
}

/** The `issueTypes` list for POST /projects. The server adds Subtask. */
export const buildTypeList = ({ bug, story, custom }) => [
  { name: 'Task' },
  ...(bug ? [{ name: 'Bug' }] : []),
  ...(story ? [{ name: 'Story' }] : []),
  ...custom.map(({ name, color }) => ({ name, color })),
];
