/*
 * Builds the WHERE clause of the issue list from validated filters (pure, no database).
 * Different filters combine with AND; values inside one filter combine with OR.
 * Every value goes through a numbered parameter; nothing user-supplied is put into the SQL text.
 *
 * filters: {
 *   status?: string[], priority?: string[], typeIds?: string[],
 *   assignee?: string[]   // user ids, or the words "me" and "unassigned"
 *   search?: string,      // matches title or key, case-insensitive
 *   includeSubtasks?: boolean,
 *   sprint?: 'none' | uuid  // 'none' = the backlog (not in any sprint), a uuid = that sprint's issues
 * }
 */
export const SORTS = {
  created: 'i.created_at',
  updated: 'i.updated_at',
  // desc = most important first (High, Medium, Low); asc = Low first
  priority: "CASE i.priority WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 1 ELSE 0 END",
  status: "CASE i.status WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END",
  key: 'i.number',
};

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

  if (filters.search) {
    const p = add(`%${escapeLike(filters.search)}%`);
    where.push(`(i.title ILIKE ${p} OR i.key ILIKE ${p})`);
  }

  return { whereSql: where.join(' AND '), params };
}

export function buildOrderBy(sort = 'created', order = 'desc') {
  // The backlog order is fixed by the spec: most important first, ties broken by the oldest.
  if (sort === 'backlog') return `${SORTS.priority} DESC, i.created_at ASC, i.number ASC`;
  const expr = SORTS[sort] ?? SORTS.created;
  const dir = order === 'asc' ? 'ASC' : 'DESC';
  return `${expr} ${dir}, i.number ${dir}`;
}

/**
 * Order inside one board column: open columns show the most important cards first (High, Medium, Low),
 * then the most recently touched; the Done column simply shows the latest finished work first.
 */
export function boardOrderBy(status) {
  return status === 'DONE'
    ? 'i.updated_at DESC, i.number DESC'
    : `${SORTS.priority} DESC, i.updated_at DESC, i.number DESC`;
}

export const BOARD_COLUMNS = ['TODO', 'IN_PROGRESS', 'DONE'];
export const BOARD_COLUMN_LIMIT = 50;
