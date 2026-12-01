import { useState } from 'react';
import { get, post } from '../../api/client.js';
import { useDebounced, useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import { ErrorBox, Field, Modal, Pagination, PriorityBadge, Spinner, StatusBadge, TypeBadge, UserChip } from '../ui.jsx';

const STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

function toggle(list, value) {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

function CreateIssueModal({ project, members, canAssign, onClose, onCreated }) {
  const { t } = useI18n();
  const standalone = project.issueTypes.filter((x) => x.category === 'STANDALONE');
  const [form, setForm] = useState({
    title: '', description: '', typeId: standalone.find((x) => x.name === 'Task')?.id || standalone[0]?.id || '',
    priority: 'MEDIUM', status: 'TODO', assigneeId: '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { title: form.title.trim(), description: form.description, typeId: form.typeId, priority: form.priority, status: form.status };
    if (canAssign && form.assigneeId) body.assigneeId = form.assigneeId;
    try {
      const created = await post(`/projects/${project.id}/issues`, body);
      onCreated(created);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Modal title={t('issue.create')} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label={t('issue.title')}><input value={form.title} onChange={set('title')} required maxLength={200} autoFocus /></Field>
        <Field label={t('issue.description')}><textarea value={form.description} onChange={set('description')} rows={4} maxLength={20000} /></Field>
        <div className="form-row">
          <Field label={t('issue.type')}>
            <select value={form.typeId} onChange={set('typeId')}>{standalone.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </Field>
          <Field label={t('issue.priority')}>
            <select value={form.priority} onChange={set('priority')}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}</select>
          </Field>
          <Field label={t('issue.status')}>
            <select value={form.status} onChange={set('status')}>{STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</select>
          </Field>
          {canAssign && (
            <Field label={t('issue.assignee')}>
              <select value={form.assigneeId} onChange={set('assigneeId')}>
                <option value="">{t('issue.unassigned')}</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name || m.userId}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{t('common.create')}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function IssuesTab({ project, members, canCreate, canAssign, refreshKey, onOpen, onChanged }) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState([]);
  const [priority, setPriority] = useState([]);
  const [typeId, setTypeId] = useState('');
  const [assignee, setAssignee] = useState('');
  const [includeSubtasks, setIncludeSubtasks] = useState(false);
  const [sort, setSort] = useState('created');
  const [order, setOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebounced(search);

  const { data, error, loading, reload } = useLoad(
    () => get(`/projects/${project.id}/issues`, {
      search: q, status, priority, typeId, assignee, includeSubtasks: includeSubtasks ? 'true' : undefined, sort, order, page, pageSize: 25,
    }),
    [project.id, q, status.join(), priority.join(), typeId, assignee, includeSubtasks, sort, order, page, refreshKey],
  );

  const resetPage = (fn) => (v) => { fn(v); setPage(1); };
  const activeFilters = status.length || priority.length || typeId || assignee || search || includeSubtasks;
  const clear = () => { setSearch(''); setStatus([]); setPriority([]); setTypeId(''); setAssignee(''); setIncludeSubtasks(false); setPage(1); };

  return (
    <div>
      <div className="toolbar">
        <input className="search" type="search" placeholder={t('issues.searchPlaceholder')} value={search} onChange={(e) => resetPage(setSearch)(e.target.value)} />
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
        <select value={`${sort}:${order}`} onChange={(e) => { const [s, o] = e.target.value.split(':'); setSort(s); setOrder(o); setPage(1); }} aria-label={t('issues.sort')}>
          <option value="created:desc">{t('issues.sortNewest')}</option>
          <option value="created:asc">{t('issues.sortOldest')}</option>
          <option value="updated:desc">{t('issues.sortUpdated')}</option>
          <option value="priority:desc">{t('issues.sortPriority')}</option>
          <option value="status:asc">{t('issues.sortStatus')}</option>
          <option value="key:asc">{t('issues.sortKey')}</option>
        </select>
        {canCreate && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>{t('issue.create')}</button>}
      </div>
      <div className="chips">
        {STATUSES.map((s) => (
          <button key={s} type="button" className={`chip ${status.includes(s) ? 'on' : ''}`} onClick={() => resetPage(setStatus)(toggle(status, s))}>{t(`status.${s}`)}</button>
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
      {data && data.data.length === 0 && <div className="empty">{activeFilters ? t('issues.noMatch') : t('issues.empty')}</div>}
      {data && data.data.length > 0 && (
        <div className="table-wrap">
          <table className="table issues-table">
            <thead>
              <tr><th>{t('issue.key')}</th><th>{t('issue.title')}</th><th>{t('issue.type')}</th><th>{t('issue.priority')}</th><th>{t('issue.status')}</th><th>{t('issue.assignee')}</th></tr>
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
                  <td><StatusBadge status={i.status} /></td>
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
