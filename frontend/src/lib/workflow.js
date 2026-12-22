/*
 * A project's workflow on the client (pure logic): its statuses and the arrows between them.
 * The Project Service has the final say (project-service/src/domain/workflow.js); these are the same rules,
 * checked while drawing so the person sees a problem before saving. The codes are the backend's codes.
 *
 * Editor state: { statuses: [{ ref, key?, name, color, category, x, y }], start: ref, transitions: [{ from, to }] }
 * `ref` is the key of a saved status, or a temporary "new-N" for one drawn in this session.
 * An arrow from A to B means an issue in A may move to B; the arrows leaving A are the only ways out of A.
 */
export const MIN_STATUSES = 2;
export const MAX_STATUSES = 12;
export const CATEGORIES = ['TODO', 'IN_PROGRESS', 'DONE'];
export const CATEGORY_COLORS = { TODO: '#6B7280', IN_PROGRESS: '#2563EB', DONE: '#16A34A' };
/** Offered one after the other for new statuses. */
export const STATUS_COLORS = ['#6B7280', '#2563EB', '#7C3AED', '#C2410C', '#0E7490', '#BE185D', '#16A34A', '#B91C1C', '#A16207', '#0F766E'];
export const BOX_W = 150;
export const BOX_H = 56;

const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,29}$/u;
export const cleanStatusName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');

/** To Do -> In Progress -> Done, every move allowed: what a project gets unless the Manager draws another. */
export function defaultWorkflow() {
  const statuses = [
    { ref: 'TODO', key: 'TODO', name: 'To Do', color: CATEGORY_COLORS.TODO, category: 'TODO', x: 40, y: 60 },
    { ref: 'IN_PROGRESS', key: 'IN_PROGRESS', name: 'In Progress', color: CATEGORY_COLORS.IN_PROGRESS, category: 'IN_PROGRESS', x: 280, y: 60 },
    { ref: 'DONE', key: 'DONE', name: 'Done', color: CATEGORY_COLORS.DONE, category: 'DONE', x: 520, y: 60 },
  ];
  const transitions = [];
  for (const a of statuses) for (const b of statuses) if (a !== b) transitions.push({ from: a.ref, to: b.ref });
  return { statuses, start: 'TODO', transitions };
}

/** The server's workflow ({ statuses: [{ key, ... }], start, transitions }) as editor state. */
export const fromServer = (wf) => ({
  statuses: wf.statuses.map((s) => ({ ref: s.key, key: s.key, name: s.name, color: s.color, category: s.category, x: s.x, y: s.y })),
  start: wf.start,
  transitions: wf.transitions.map((t) => ({ ...t })),
});

/** The body for POST /projects (`workflow`) or PUT /projects/:id/workflow. */
export const toPayload = (state, replacements) => ({
  statuses: state.statuses.map(({ ref, key, name, color, category, x, y }) => ({
    ref, ...(key ? { key } : {}), name: cleanStatusName(name), color, category, x: Math.round(x), y: Math.round(y),
  })),
  start: state.start,
  transitions: state.transitions,
  ...(replacements ? { replacements } : {}),
});

/** Refs that no arrow path reaches from the start status. */
export function unreachable(state) {
  const out = new Map(state.statuses.map((s) => [s.ref, []]));
  for (const t of state.transitions) out.get(t.from)?.push(t.to);
  if (!out.has(state.start)) return state.statuses.map((s) => s.ref);
  const seen = new Set([state.start]);
  const queue = [state.start];
  while (queue.length) {
    for (const next of out.get(queue.shift()) ?? []) {
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return state.statuses.filter((s) => !seen.has(s.ref)).map((s) => s.ref);
}

/**
 * Everything that would stop the server from accepting the workflow.
 * @returns [{ code, names? }] (empty when it can be saved)
 */
export function validateWorkflow(state) {
  const problems = [];
  const list = state.statuses;
  if (list.length < MIN_STATUSES) problems.push({ code: 'TOO_FEW_STATUSES' });
  if (list.length > MAX_STATUSES) problems.push({ code: 'TOO_MANY_STATUSES' });

  const badNames = list.filter((s) => !NAME_RE.test(cleanStatusName(s.name)));
  if (badNames.length) problems.push({ code: 'INVALID_STATUS_NAME' });
  const seen = new Map();
  for (const s of list) {
    const lower = cleanStatusName(s.name).toLowerCase();
    if (lower && seen.has(lower)) problems.push({ code: 'DUPLICATE_STATUS_NAME', names: [cleanStatusName(s.name)] });
    seen.set(lower, true);
  }

  const start = list.find((s) => s.ref === state.start);
  if (!start) problems.push({ code: 'NO_START_STATUS' });
  else if (start.category === 'DONE') problems.push({ code: 'INVALID_START_STATUS' });
  if (!list.some((s) => s.category === 'DONE')) problems.push({ code: 'NO_DONE_STATUS' });

  if (start) {
    const lost = unreachable(state);
    if (lost.length) {
      problems.push({ code: 'UNREACHABLE_STATUS', names: lost.map((ref) => list.find((s) => s.ref === ref).name) });
    }
  }
  return problems;
}

export const hasArrow = (state, from, to) => state.transitions.some((t) => t.from === from && t.to === to);

/** Adds the arrow when missing, removes it when present. Arrows to the same status are ignored. */
export function toggleArrow(state, from, to) {
  if (from === to) return state;
  return hasArrow(state, from, to)
    ? { ...state, transitions: state.transitions.filter((t) => !(t.from === from && t.to === to)) }
    : { ...state, transitions: [...state.transitions, { from, to }] };
}

/** Removes a status with its arrows; when it was the start status, another non-Done status takes over. */
export function removeStatus(state, ref) {
  const statuses = state.statuses.filter((s) => s.ref !== ref);
  const transitions = state.transitions.filter((t) => t.from !== ref && t.to !== ref);
  const start = state.start === ref ? (statuses.find((s) => s.category !== 'DONE') ?? statuses[0])?.ref ?? null : state.start;
  return { statuses, transitions, start };
}

/** A new status placed where it does not cover another box. */
export function addStatus(state, { name, category = 'IN_PROGRESS', color }) {
  let n = 1;
  while (state.statuses.some((s) => s.ref === `new-${n}`)) n += 1;
  const taken = (x, y) => state.statuses.some((s) => Math.abs(s.x - x) < BOX_W && Math.abs(s.y - y) < BOX_H + 10);
  let x = 40;
  let y = 60;
  for (let i = 0; taken(x, y) && i < 60; i += 1) {
    x += BOX_W + 90;
    if (x > 760) { x = 40; y += BOX_H + 70; }
  }
  const status = { ref: `new-${n}`, name, category, color: color ?? STATUS_COLORS[state.statuses.length % STATUS_COLORS.length], x, y };
  return { state: { ...state, statuses: [...state.statuses, status] }, ref: status.ref };
}

// ---------------------------------------------------------------- using a saved workflow

/** The status with this key, or a stand-in for an unknown/legacy key. */
export function statusOf(workflow, key) {
  const s = workflow?.statuses?.find((x) => x.key === key);
  if (s) return s;
  const category = CATEGORIES.includes(key) ? key : 'TODO';
  return { key, name: null, color: CATEGORY_COLORS[category], category };
}

/** Where an issue in `from` may move: the arrows leaving it; a Manager may skip steps (any other status). */
export function nextStatuses(workflow, from, isManager = false) {
  if (!workflow) return [];
  if (isManager) return workflow.statuses.filter((s) => s.key !== from).map((s) => s.key);
  const allowed = new Set(workflow.transitions.filter((t) => t.from === from).map((t) => t.to));
  return workflow.statuses.filter((s) => allowed.has(s.key)).map((s) => s.key);
}

/** Keys of saved statuses that the edited state no longer has (their issues need a new home). */
export const removedKeys = (saved, state) => {
  const kept = new Set(state.statuses.map((s) => s.ref));
  return (saved?.statuses ?? []).map((s) => s.key).filter((k) => !kept.has(k));
};
