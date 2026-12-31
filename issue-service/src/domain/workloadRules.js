import { DUE_SOON_DAYS } from './issueQuery.js';
import { priorityScore } from './priorityScore.js';

/*
 * Workload analysis of one project (pure logic).
 *
 *  - Load = points of a person's open issues and subtasks: High 3, Medium 2, Low 1.
 *  - Overloaded: at least 8 points and 1.5 times the team average, or 20 points whatever the others have.
 *    The average counts the people who do the work: Managers and Developers, not Viewers.
 *  - Suggestions go to the least loaded active Developer (a Manager only when there is no Developer):
 *      ASSIGN     an unassigned open issue, highest smart priority first
 *      REBALANCE  a not yet started issue of an overloaded person, least urgent first, when the receiver
 *                 would still have less work than the giver
 *    Every suggestion counts in the next one, so they can all be accepted together.
 */
export const LOAD_POINTS = { HIGH: 3, MEDIUM: 2, LOW: 1 };
export const OVERLOAD = { ratio: 1.5, minPoints: 8, maxPoints: 20 };
export const MAX_SUGGESTIONS = 10; // of each kind

export const pointsOf = (issue) => LOAD_POINTS[issue.priority] ?? 1;

export function loadLevel(points, average) {
  if (points >= OVERLOAD.maxPoints) return 'OVERLOADED';
  if (points >= OVERLOAD.minPoints && points >= average * OVERLOAD.ratio) return 'OVERLOADED';
  return points === 0 || points <= average / 2 ? 'AVAILABLE' : 'NORMAL';
}

const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const works = (p) => p.role === 'MANAGER' || p.role === 'DEVELOPER';
const averageOf = (loads) => (loads.length ? loads.reduce((a, b) => a + b, 0) / loads.length : 0);

/**
 * @param members [{ userId, role, active }]
 * @param issues  open issues: [{ id, key, title, priority, dueDate, statusCategory, assigneeId }]
 * @returns { average, people: [...], unassigned: { open, points, overdue } }  people: most loaded first
 */
export function analyseWorkload(members, issues, today) {
  const soon = addDays(today, DUE_SOON_DAYS);
  const tally = (list) => ({
    open: list.length,
    inProgress: list.filter((i) => i.statusCategory === 'IN_PROGRESS').length,
    overdue: list.filter((i) => i.dueDate && i.dueDate < today).length,
    dueSoon: list.filter((i) => i.dueDate && i.dueDate >= today && i.dueDate <= soon).length,
    byPriority: Object.fromEntries(['HIGH', 'MEDIUM', 'LOW'].map((p) => [p, list.filter((i) => i.priority === p).length])),
    points: list.reduce((a, i) => a + pointsOf(i), 0),
  });
  const rows = members
    .map((m) => ({ ...m, ...tally(issues.filter((i) => i.assigneeId === m.userId)) }))
    .filter((p) => works(p) || p.open > 0); // a Viewer appears only when they still hold work
  const average = averageOf(rows.filter(works).map((p) => p.points));
  return {
    average: Math.round(average * 10) / 10,
    people: rows.map((p) => ({ ...p, level: loadLevel(p.points, average) })).sort((a, b) => b.points - a.points || b.open - a.open),
    unassigned: tally(issues.filter((i) => !i.assigneeId)),
  };
}

/** The people new work may go to. */
function candidates(people) {
  const active = people.filter((p) => p.active !== false);
  const developers = active.filter((p) => p.role === 'DEVELOPER');
  return developers.length ? developers : active.filter((p) => p.role === 'MANAGER');
}

/** @returns {string|null} the user id of the least loaded candidate */
export function leastLoaded(people, load = new Map(people.map((p) => [p.userId, p.points])), except = null) {
  const list = candidates(people).filter((p) => p.userId !== except);
  if (!list.length) return null;
  return list.reduce((best, p) => (load.get(p.userId) < load.get(best.userId) ? p : best)).userId;
}

/** @returns [{ kind: 'ASSIGN'|'REBALANCE', issue, from: userId|null, to: userId }] */
export function suggestAssignments(people, issues, today) {
  const load = new Map(people.map((p) => [p.userId, p.points]));
  const score = (i) => priorityScore(i, today).total;
  const out = [];

  const unassigned = issues.filter((i) => !i.assigneeId).sort((a, b) => score(b) - score(a)).slice(0, MAX_SUGGESTIONS);
  for (const issue of unassigned) {
    const to = leastLoaded(people, load);
    if (!to) return out;
    load.set(to, load.get(to) + pointsOf(issue));
    out.push({ kind: 'ASSIGN', issue, from: null, to });
  }

  let moved = 0;
  for (const person of people.filter((p) => p.level === 'OVERLOADED')) {
    const movable = issues
      .filter((i) => i.assigneeId === person.userId && i.statusCategory === 'TODO')
      .sort((a, b) => score(a) - score(b));
    for (const issue of movable) {
      const average = averageOf(people.filter(works).map((p) => load.get(p.userId)));
      if (moved >= MAX_SUGGESTIONS || loadLevel(load.get(person.userId), average) !== 'OVERLOADED') break;
      const to = leastLoaded(people, load, person.userId);
      if (!to || load.get(to) + pointsOf(issue) >= load.get(person.userId)) break;
      load.set(to, load.get(to) + pointsOf(issue));
      load.set(person.userId, load.get(person.userId) - pointsOf(issue));
      out.push({ kind: 'REBALANCE', issue, from: person.userId, to });
      moved += 1;
    }
  }
  return out;
}
