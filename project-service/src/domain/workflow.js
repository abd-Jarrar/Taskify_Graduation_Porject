import { AppError } from '../utils/errors.js';

/*
 * A project's workflow (pure logic, no database): its statuses and the arrows between them.
 *
 * - A status has a `key` (internal id, never changes, stored on every issue), a name, a colour and a
 *   category: TODO, IN_PROGRESS or DONE. The category tells the rest of the system what the status
 *   means (for example: issues in a DONE status count as finished in sprints and progress bars).
 * - An arrow from A to B means "an issue in A may move to B". The arrows leaving a status are the
 *   complete list of where an issue in it can go next (Managers may still skip steps).
 * - Exactly one start status (new issues begin there), not in the DONE category.
 * - At least one DONE status, and every status can be reached from the start status.
 *
 * The client names statuses by `ref`: the key of an existing status, or any temporary text for a new
 * one (e.g. "new-1"). Arrows, the start status and replacements use the same refs.
 */
export const MIN_STATUSES = 2;
export const MAX_STATUSES = 12;
export const CATEGORIES = ['TODO', 'IN_PROGRESS', 'DONE'];
export const CATEGORY_COLORS = { TODO: '#6B7280', IN_PROGRESS: '#2563EB', DONE: '#16A34A' };

const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,29}$/u;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const KEY_RE = /^[A-Z][A-Z0-9_]{0,29}$/;
const MAX_XY = 4000;

const bad = (code, message, details) => new AppError(400, code, message, details);

export const cleanName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');

/** The workflow of a new project when the Manager does not design one: To Do, In Progress, Done, every move allowed. */
export function defaultWorkflow() {
  const statuses = [
    { ref: 'TODO', key: 'TODO', name: 'To Do', category: 'TODO', x: 40, y: 60 },
    { ref: 'IN_PROGRESS', key: 'IN_PROGRESS', name: 'In Progress', category: 'IN_PROGRESS', x: 280, y: 60 },
    { ref: 'DONE', key: 'DONE', name: 'Done', category: 'DONE', x: 520, y: 60 },
  ];
  const transitions = [];
  for (const a of statuses) for (const b of statuses) if (a !== b) transitions.push({ from: a.ref, to: b.ref });
  return { statuses, start: 'TODO', transitions };
}

/** Turns a name into a key candidate: "Code review" -> "CODE_REVIEW". Non-Latin names give "S". */
export function slugKey(name) {
  const slug = cleanName(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 26);
  return /^[A-Z]/.test(slug) ? slug : 'S';
}

function uniqueKey(base, used) {
  if (!used.has(base) && base !== 'S') return base;
  for (let n = base === 'S' ? 1 : 2; ; n += 1) {
    const candidate = `${base}${base === 'S' ? '' : '_'}${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/**
 * Validates a workflow and gives it keys.
 * @param input     { statuses: [{ ref, key?, name, color?, category, x?, y? }], start: ref, transitions: [{ from, to }] }
 * @param existingKeys keys the project already has (kept when a ref names one, never given to a new status)
 * @returns { statuses: [{ key, name, color, category, position, x, y, isStart }], transitions: [{ from, to }], keyOf: Map(ref -> key) }
 */
export function buildWorkflow(input, existingKeys = []) {
  const wf = input == null ? defaultWorkflow() : input;
  if (!wf || !Array.isArray(wf.statuses)) throw bad('INVALID_WORKFLOW', 'The workflow needs a list of statuses');
  const list = wf.statuses;
  if (list.length < MIN_STATUSES) throw bad('TOO_FEW_STATUSES', `A workflow needs at least ${MIN_STATUSES} statuses`);
  if (list.length > MAX_STATUSES) throw bad('TOO_MANY_STATUSES', `A workflow can have at most ${MAX_STATUSES} statuses`);

  const existing = new Set(existingKeys);
  const used = new Set(existingKeys); // a removed key is never handed to a new status
  const keyOf = new Map();
  const names = new Set();
  const statuses = [];

  // Existing statuses keep their key; claim those first so a new status cannot take one.
  for (const raw of list) {
    const ref = String(raw?.ref ?? '');
    if (!ref) throw bad('INVALID_STATUS', 'Every status needs a ref');
    if (keyOf.has(ref)) throw bad('DUPLICATE_STATUS_REF', `Status "${ref}" appears more than once`);
    if (existing.has(ref)) keyOf.set(ref, ref);
    else keyOf.set(ref, null);
  }

  list.forEach((raw, position) => {
    const ref = String(raw.ref);
    const name = cleanName(raw.name);
    if (!NAME_RE.test(name)) {
      throw bad('INVALID_STATUS_NAME', `Status name "${name}" is not valid (1-30 letters, digits, spaces, - or _)`);
    }
    const lower = name.toLowerCase();
    if (names.has(lower)) throw bad('DUPLICATE_STATUS_NAME', `Status "${name}" appears more than once`);
    names.add(lower);

    const category = raw.category;
    if (!CATEGORIES.includes(category)) throw bad('INVALID_STATUS_CATEGORY', `Status "${name}" needs a category: To do, In progress or Done`);
    const color = String(raw.color ?? CATEGORY_COLORS[category]).toUpperCase();
    if (!COLOR_RE.test(color)) throw bad('INVALID_STATUS_COLOR', `Color "${color}" must look like #A1B2C3`);

    let key = keyOf.get(ref);
    if (!key) {
      // A new status may suggest its key (the default workflow does); otherwise it comes from the name.
      const hint = typeof raw.key === 'string' && KEY_RE.test(raw.key) && !used.has(raw.key) ? raw.key : null;
      key = hint ?? uniqueKey(slugKey(name), used);
      keyOf.set(ref, key);
    }
    used.add(key);

    const coord = (v, fallback) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(MAX_XY, Math.round(Number(v)))) : fallback);
    statuses.push({
      key, name, color, category, position,
      x: coord(raw.x, 40 + (position % 4) * 240),
      y: coord(raw.y, 60 + Math.floor(position / 4) * 140),
      isStart: false,
    });
  });

  const resolve = (ref, what) => {
    const key = keyOf.get(String(ref ?? ''));
    if (!key) throw bad('UNKNOWN_STATUS_REF', `${what} names a status that is not in the workflow`);
    return key;
  };

  const startKey = resolve(wf.start, 'The start status');
  const start = statuses.find((s) => s.key === startKey);
  if (start.category === 'DONE') throw bad('INVALID_START_STATUS', 'The start status cannot be a Done status');
  start.isStart = true;

  if (!statuses.some((s) => s.category === 'DONE')) throw bad('NO_DONE_STATUS', 'The workflow needs at least one Done status');

  if (!Array.isArray(wf.transitions ?? [])) throw bad('INVALID_WORKFLOW', 'transitions must be a list');
  const seen = new Set();
  const transitions = [];
  for (const t of wf.transitions ?? []) {
    const from = resolve(t?.from, 'An arrow');
    const to = resolve(t?.to, 'An arrow');
    if (from === to) throw bad('SELF_TRANSITION', 'An arrow cannot point back to the same status');
    const id = `${from}>${to}`;
    if (seen.has(id)) continue; // the same arrow twice is harmless; keep one
    seen.add(id);
    transitions.push({ from, to });
  }

  const unreachable = unreachableKeys(statuses.map((s) => s.key), startKey, transitions);
  if (unreachable.length) {
    const label = unreachable.map((k) => statuses.find((s) => s.key === k).name).join(', ');
    throw bad('UNREACHABLE_STATUS', `No arrow path leads from the start status to: ${label}`, { statuses: unreachable });
  }

  return { statuses, transitions, keyOf };
}

/** Keys that cannot be reached from `start` by following arrows. */
export function unreachableKeys(keys, start, transitions) {
  const out = new Map(keys.map((k) => [k, []]));
  for (const t of transitions) out.get(t.from)?.push(t.to);
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    for (const next of out.get(queue.shift()) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return keys.filter((k) => !seen.has(k));
}

/**
 * Checks what happens to the issues of removed statuses.
 * @param oldKeys       the project's current status keys
 * @param built         buildWorkflow's result for the new workflow
 * @param replacements  { removedKey: ref } chosen by the Manager
 * @returns [{ from, to }] one move per removed status
 */
export function resolveReplacements(oldKeys, built, replacements = {}) {
  const kept = new Set(built.statuses.map((s) => s.key));
  const moves = [];
  for (const key of oldKeys) {
    if (kept.has(key)) continue;
    const ref = replacements[key];
    const to = ref == null ? undefined : built.keyOf.get(String(ref));
    if (!to) {
      throw bad('REPLACEMENT_REQUIRED', `Choose where the issues of the removed status "${key}" should go`, { status: key });
    }
    moves.push({ from: key, to });
  }
  return moves;
}
