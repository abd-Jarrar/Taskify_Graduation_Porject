import { scoreSql } from './priorityScore.js';

/*
 * Builds the WHERE clause of the issue list from validated filters (pure, no database).
 * Different filters combine with AND; values inside one filter combine with OR.
 * Every value goes through a numbered parameter; nothing user-supplied is put into the SQL text.
 *
 * filters: {
 *   status?: string[]           // status keys of the project's workflow
 *   statusCategory?: string[]   // TODO | IN_PROGRESS | DONE (e.g. "open" = TODO + IN_PROGRESS)
 *   priority?: string[], typeIds?: string[],
 *   assignee?: string[]   // user ids, or the words "me" and "unassigned"
 *   search?: string,      // matches title or key, case-insensitive
 *   includeSubtasks?: boolean,
 *   sprint?: 'none' | uuid  // 'none' = the backlog (not in any sprint), a uuid = that sprint's issues
 *   dueFrom?, dueTo?: 'YYYY-MM-DD'   // due date in this range, both days included (the calendar)
 *   due?: 'overdue' | 'soon' | 'none', today?: 'YYYY-MM-DD'   // deadlines; finished issues are never overdue or due soon
 * }
 */
export const SORTS = {
  created: 'i.created_at',
  updated: 'i.updated_at',
  // desc = most important first (High, Medium, Low); asc = Low first
  priority: "CASE i.priority WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 1 ELSE 0 END",
  // By category; inside one category buildOrderBy adds the order of the statuses on the workflow map.
  status: "CASE i.status_category WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END",
  key: 'i.number',
  due: 'i.due_date',
};

/** "Due soon" = open and due from today up to this many days ahead. */
export const DUE_SOON_DAYS = 3;

export const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');

export function buildListFilter({ projectId, userId, filters = {} }) {
  const params = [projectId];
  const where = ['i.project_id = $1'];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (!filters.includeSubtasks) where.push('i.parent_id IS NULL');

  if (filters.status?.length) where.push(`i.status = ANY(${add(filters.status)}::text[])`);
  if (filters.statusCategory?.length) where.push(`i.status_category = ANY(${add(filters.statusCategory)}::text[])`);
  if (filters.priority?.length) where.push(`i.priority = ANY(${add(filters.priority)}::text[])`);
  if (filters.typeIds?.length) where.push(`i.type_id = ANY(${add(filters.typeIds)}::uuid[])`);

  if (filters.assignee?.length) {
    const ids = new Set();
    let unassigned = false;
    for (const token of filters.assignee) {
      if (token === 'unassigned') unassigned = true;
      else if (token === 'me') ids.add(userId);
      else ids.add(token);
    }
    const parts = [];
    if (ids.size) parts.push(`i.assignee_id = ANY(${add([...ids])}::uuid[])`);
    if (unassigned) parts.push('i.assignee_id IS NULL');
    where.push(`(${parts.join(' OR ')})`);
  }

  if (filters.sprint === 'none') where.push('i.sprint_id IS NULL');
  else if (filters.sprint) where.push(`i.sprint_id = ${add(filters.sprint)}::uuid`);

  if (filters.due === 'none') where.push('i.due_date IS NULL');
  else if (filters.due === 'overdue') {
    where.push(`i.due_date < ${add(filters.today)}::date AND i.status_category <> 'DONE'`);
  } else if (filters.due === 'soon') {
    const p = add(filters.today);
    where.push(`i.due_date BETWEEN ${p}::date AND ${p}::date + ${DUE_SOON_DAYS} AND i.status_category <> 'DONE'`);
  }

  if (filters.dueFrom) where.push(`i.due_date >= ${add(filters.dueFrom)}::date`);
  if (filters.dueTo) where.push(`i.due_date <= ${add(filters.dueTo)}::date`);

  if (filters.search) {
    const p = add(`%${escapeLike(filters.search)}%`);
    where.push(`(i.title ILIKE ${p} OR i.key ILIKE ${p})`);
  }

  return { whereSql: where.join(' AND '), params };
}

/**
 * @param statusOrderParam  for sort=status: the placeholder (e.g. "$7::text[]") of the workflow's status keys
 *                          in map order, so statuses of one category keep the Manager's order
 * @param todayParam        for sort=score and sort=backlog: the placeholder of today's date
 */
export function buildOrderBy(sort = 'created', order = 'desc', statusOrderParam = null, todayParam = null) {
  // The backlog order is fixed: highest smart priority first (finished issues last), ties broken by the oldest.
  if (sort === 'backlog') return `${scoreSql(todayParam)} DESC, i.created_at ASC, i.number ASC`;
  const expr = SORTS[sort] ?? SORTS.created;
  const dir = order === 'asc' ? 'ASC' : 'DESC';
  if (sort === 'score') return `${scoreSql(todayParam)} ${dir}, i.number ${dir}`;
  // Open work first; inside each part the issues without a due date come last whichever way it is sorted.
  if (sort === 'due') return `(i.status_category = 'DONE') ASC, i.due_date ${dir} NULLS LAST, i.number ${dir}`;
  const within = sort === 'status' && statusOrderParam ? `, array_position(${statusOrderParam}, i.status::text) ${dir}` : '';
  return `${expr} ${dir}${within}, i.number ${dir}`;
}

/**
 * Order inside one board column: open columns show the most important cards first (High, Medium, Low),
 * then the most recently touched; columns of finished statuses (category DONE) show the latest work first.
 */
export function boardOrderBy(category) {
  return category === 'DONE'
    ? 'i.updated_at DESC, i.number DESC'
    : `${SORTS.priority} DESC, i.updated_at DESC, i.number DESC`;
}

export const BOARD_COLUMN_LIMIT = 50;
