import { useState } from 'react';
import { get } from '../../api/client.js';
import { useDebounced, useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import Icon from '../Icon.jsx';
import CreateIssueModal from './CreateIssueModal.jsx';
import { DueBadge, EmptyState, ErrorBox, Pagination, PriorityBadge, ScoreBadge, Spinner, StatusBadge, TypeBadge, UserChip } from '../ui.jsx';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

function toggle(list, value) {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export default function IssuesTab({ project, members, canCreate, canAssign, refreshKey, onOpen, onChanged }) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState([]);
  const [priority, setPriority] = useState([]);
  const [typeId, setTypeId] = useState('');
  const [assignee, setAssignee] = useState('');
  const [includeSubtasks, setIncludeSubtasks] = useState(false);
  const [due, setDue] = useState(''); // '', 'overdue', 'soon', 'none'
  const [sort, setSort] = useState('created');
  const [order, setOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebounced(search);

  const { data, error, loading, reload } = useLoad(
    () => get(`/projects/${project.id}/issues`, {
      search: q, status, priority, typeId, assignee, due: due || undefined, includeSubtasks: includeSubtasks ? 'true' : undefined, sort, order, page, pageSize: 25,
    }),
    [project.id, q, status.join(), priority.join(), typeId, assignee, due, includeSubtasks, sort, order, page, refreshKey],
  );

  const resetPage = (fn) => (v) => { fn(v); setPage(1); };
  const activeFilters = status.length || priority.length || typeId || assignee || due || search || includeSubtasks;
  const clear = () => { setSearch(''); setStatus([]); setPriority([]); setTypeId(''); setAssignee(''); setDue(''); setIncludeSubtasks(false); setPage(1); };

  return (
    <div>
      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" size={16} />
          <input type="search" placeholder={t('issues.searchPlaceholder')} value={search} onChange={(e) => resetPage(setSearch)(e.target.value)} />
        </div>
        <select value={typeId} onChange={(e) => resetPage(setTypeId)(e.target.value)} aria-label={t('issue.type')}>
          <option value="">{t('issues.allTypes')}</option>
          {project.issueTypes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <select value={assignee} onChange={(e) => resetPage(setAssignee)(e.target.value)} aria-label={t('issue.assignee')}>
          <option value="">{t('issues.anyAssignee')}</option>
          <option value="me">{t('issues.assignedToMe')}</option>
          <option value="unassigned">{t('issue.unassigned')}</option>
          {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name || m.userId}</option>)}
        </select>
        <select value={due} onChange={(e) => resetPage(setDue)(e.target.value)} aria-label={t('due.label')}>
          <option value="">{t('due.any')}</option>
          <option value="overdue">{t('due.filterOverdue')}</option>
          <option value="soon">{t('due.filterSoon')}</option>
          <option value="none">{t('due.filterNone')}</option>
        </select>
        <select value={`${sort}:${order}`} onChange={(e) => { const [s, o] = e.target.value.split(':'); setSort(s); setOrder(o); setPage(1); }} aria-label={t('issues.sort')}>
          <option value="created:desc">{t('issues.sortNewest')}</option>
          <option value="created:asc">{t('issues.sortOldest')}</option>
          <option value="updated:desc">{t('issues.sortUpdated')}</option>
          <option value="score:desc">{t('score.sort')}</option>
          <option value="due:asc">{t('due.sortSoonest')}</option>
          <option value="priority:desc">{t('issues.sortPriority')}</option>
          <option value="status:asc">{t('issues.sortStatus')}</option>
          <option value="key:asc">{t('issues.sortKey')}</option>
        </select>
        {canCreate && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />{t('issue.create')}</button>}
      </div>
      <div className="chips">
        {project.workflow.statuses.map(({ key, name }) => (
          <button key={key} type="button" className={`chip ${status.includes(key) ? 'on' : ''}`} onClick={() => resetPage(setStatus)(toggle(status, key))}>{name}</button>
        ))}
        <span className="chip-sep" />
        {PRIORITIES.map((p) => (
          <button key={p} type="button" className={`chip ${priority.includes(p) ? 'on' : ''}`} onClick={() => resetPage(setPriority)(toggle(priority, p))}>{t(`priority.${p}`)}</button>
        ))}
        <span className="chip-sep" />
        <label className="check"><input type="checkbox" checked={includeSubtasks} onChange={(e) => resetPage(setIncludeSubtasks)(e.target.checked)} /> {t('issues.showSubtasks')}</label>
        {activeFilters ? <button type="button" className="link-btn" onClick={clear}>{t('issues.clearFilters')}</button> : null}
      </div>

      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data && data.data.length === 0 && <EmptyState icon="inbox" title={activeFilters ? t('issues.noMatch') : t('issues.empty')} />}
      {data && data.data.length > 0 && (
        <div className="table-wrap">
          <table className="table issues-table">
            <thead>
              <tr><th>{t('issue.key')}</th><th>{t('issue.title')}</th><th>{t('issue.type')}</th><th>{t('issue.priority')}</th><th>{t('issue.status')}</th><th>{t('due.label')}</th><th title={t('score.help')}>{t('score.label')}</th><th>{t('issue.assignee')}</th></tr>
            </thead>
            <tbody>
              {data.data.map((i) => (
                <tr key={i.id} className="clickable" onClick={() => onOpen(i.key)}>
                  <td dir="ltr" className="nowrap">{i.key}</td>
                  <td>
                    {i.parentKey && <span className="muted small" dir="ltr">{i.parentKey} › </span>}
                    {i.title}
                    {i.subtasks?.total > 0 && <span className="muted small"> ({i.subtasks.done}/{i.subtasks.total})</span>}
                  </td>
                  <td><TypeBadge type={i.type} /></td>
                  <td><PriorityBadge priority={i.priority} /></td>
                  <td><StatusBadge status={i.status} workflow={project.workflow} /></td>
                  <td className="nowrap"><DueBadge issue={i} compact /></td>
                  <td><ScoreBadge score={i.score} /></td>
                  <td><UserChip user={i.assignee} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination pagination={data?.pagination} onPage={setPage} />
      {creating && (
        <CreateIssueModal project={project} members={members} canAssign={canAssign} onClose={() => setCreating(false)}
          onCreated={(created) => { setCreating(false); onChanged(); onOpen(created.key); }} />
      )}
    </div>
  );
}
