/*
 * Moving an issue through its project's workflow (pure logic).
 * `wf` is the Project Service's answer: { statuses: [{ key, name, color, category, position, isStart }],
 * start: key, transitions: [{ from, to }] }.
 *
 *  - The arrows leaving a status are the complete list of where an issue in it may go next.
 *  - A Manager may skip steps: any status of the workflow is allowed.
 */
export const findStatus = (wf, key) => wf.statuses.find((s) => s.key === key) ?? null;

export const startStatus = (wf) => findStatus(wf, wf.start) ?? wf.statuses[0];

/** The keys an issue in `from` may move to, in workflow order. */
export function nextStatuses(wf, from, { isManager = false } = {}) {
  if (isManager) return wf.statuses.filter((s) => s.key !== from).map((s) => s.key);
  const allowed = new Set(wf.transitions.filter((t) => t.from === from).map((t) => t.to));
  return wf.statuses.filter((s) => allowed.has(s.key)).map((s) => s.key);
}

export const canTransition = (wf, from, to, opts) =>
  from !== to && Boolean(findStatus(wf, to)) && nextStatuses(wf, from, opts).includes(to);

/** For legacy rows and activity entries written before workflows: the key was the category. */
export const categoryOf = (wf, key) => findStatus(wf, key)?.category ?? (['TODO', 'IN_PROGRESS', 'DONE'].includes(key) ? key : 'TODO');

/** A short public view of a status, for API answers. */
export const statusOut = (s) => (s ? { key: s.key, name: s.name, color: s.color, category: s.category } : null);
