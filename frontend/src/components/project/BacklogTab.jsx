import { useState } from 'react';
import { get, post } from '../../api/client.js';
import { useDebounced, useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import Icon from '../Icon.jsx';
import CreateIssueModal from './CreateIssueModal.jsx';
import { SprintActions, SprintDates, SprintFormModal, SprintStatusBadge } from './SprintParts.jsx';
import { DueBadge, EmptyState, ErrorBox, Pagination, PriorityBadge, ScoreBadge, Spinner, StatusBadge, TypeBadge, UserChip } from '../ui.jsx';

/**
 * Planning page: the planned and active sprints, then the backlog (every issue that is in no sprint).
 * The Manager plans by moving issues between them with the "Move to" menu on each row;
 * that only sets or clears the issue's sprint. Past sprints are listed below, read-only.
 */
export default function BacklogTab({ project, members, canCreate, canAssign, canManage, refreshKey, onOpen, onChanged }) {
  const { t } = useI18n();
  const [form, setForm] = useState(null); // null | 'new' | sprint being edited
  const [creating, setCreating] = useState(false);
  const [moveError, setMoveError] = useState(null);

  const sprints = useLoad(() => get(`/projects/${project.id}/sprints`), [project.id, refreshKey]);
  const open = (sprints.data?.data ?? []).filter((s) => s.status !== 'COMPLETED');
  const past = (sprints.data?.data ?? []).filter((s) => s.status === 'COMPLETED');

  const move = async (issueKey, sprintId) => {
    setMoveError(null);
    try {
      await post(`/projects/${project.id}/sprints/move`, { issueKeys: [issueKey], sprintId });
      onChanged();
    } catch (err) {
      setMoveError(err);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <h2 className="toolbar-title">{t('backlog.title')}</h2>
        {canManage && <button type="button" className="btn btn-push" onClick={() => setForm('new')}><Icon name="plus" size={16} />{t('sprint.create')}</button>}
        {canCreate && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />{t('issue.create')}</button>}
      </div>
      <ErrorBox error={sprints.error} onRetry={sprints.reload} />
      <ErrorBox error={moveError} />
      {sprints.loading && !sprints.data && <Spinner />}

      {open.map((s) => (
        <section key={s.id} className={`panel sprint sprint-${s.status.toLowerCase()}`}>
          <header className="sprint-head">
            <div>
              <h3>{s.name} <SprintStatusBadge status={s.status} /></h3>
              <SprintDates sprint={s} />
              {s.goal && <p className="muted small sprint-goal">{s.goal}</p>}
            </div>
            <div className="sprint-side">
              <span className="muted small">{t('sprint.progress', { done: s.doneCount, total: s.issueCount })}</span>
              {canManage && <SprintActions projectId={project.id} sprint={s} onChanged={onChanged} onEdit={() => setForm(s)} />}
            </div>
          </header>
          <IssueRows
            project={project} members={members} refreshKey={refreshKey} onOpen={onOpen}
            params={{ sprint: s.id }} pageSize={50} emptyText={t('sprint.emptyPlan')}
            moveOptions={canManage ? { current: s.id, sprints: open, onMove: move } : null}
          />
        </section>
      ))}

      <section className="panel backlog">
        <header className="sprint-head"><div><h3>{t('backlog.heading')}</h3><p className="muted small">{t('backlog.hint')}</p></div></header>
        <IssueRows
          project={project} members={members} refreshKey={refreshKey} onOpen={onOpen}
          params={{ sprint: 'none' }} pageSize={25} paged searchable emptyText={t('backlog.empty')}
          moveOptions={canManage ? { current: null, sprints: open, onMove: move } : null}
        />
      </section>

      {past.length > 0 && (
        <section className="panel">
          <header className="sprint-head"><h3>{t('sprint.past')}</h3></header>
          <ul className="past-sprints">
            {past.map((s) => <PastSprint key={s.id} sprint={s} project={project} members={members} refreshKey={refreshKey} onOpen={onOpen} />)}
          </ul>
        </section>
      )}

      {form && (
        <SprintFormModal projectId={project.id} sprint={form === 'new' ? null : form} onClose={() => setForm(null)}
          onSaved={() => { setForm(null); onChanged(); }} />
      )}
      {creating && (
        <CreateIssueModal project={project} members={members} canAssign={canAssign} onClose={() => setCreating(false)}
          onCreated={(created) => { setCreating(false); onChanged(); onOpen(created.key); }} />
      )}
    </div>
  );
}

function PastSprint({ sprint: s, project, members, refreshKey, onOpen }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <li>
      <div className="past-row">
        <strong>{s.name}</strong>
        <SprintDates sprint={s} />
        <span className="muted small">{t('sprint.pastResult', { done: s.completedCount ?? 0, total: (s.completedCount ?? 0) + (s.unfinishedCount ?? 0) })}</span>
        <button type="button" className="link-btn" onClick={() => setShow((v) => !v)}>{show ? t('sprint.hideIssues') : t('sprint.showIssues')}</button>
      </div>
      {show && <IssueRows project={project} members={members} refreshKey={refreshKey} onOpen={onOpen} params={{ sprint: s.id }} pageSize={50} emptyText={t('sprint.emptyPast')} moveOptions={null} />}
    </li>
  );
}

/** A table of issues for one sprint (or the backlog). `moveOptions` adds the Manager's "Move to" menu. */
function IssueRows({ project, refreshKey, onOpen, params, pageSize, paged = false, searchable = false, emptyText, moveOptions }) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, reload } = useLoad(
    () => get(`/projects/${project.id}/issues`, { ...params, search: q, sort: 'backlog', page, pageSize }),
    [project.id, params.sprint, q, page, refreshKey],
  );
  return (
    <div>
      {searchable && (
        <div className="toolbar toolbar-inline">
          <div className="search-box">
            <Icon name="search" size={16} />
            <input type="search" placeholder={t('issues.searchPlaceholder')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
        </div>
      )}
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data && data.data.length === 0 && <EmptyState icon="inbox" title={q ? t('issues.noMatch') : emptyText} />}
      {data && data.data.length > 0 && (
        <div className="table-wrap">
          <table className="table issues-table">
            <thead>
              <tr>
                <th>{t('issue.key')}</th><th>{t('issue.title')}</th><th>{t('issue.type')}</th><th>{t('issue.priority')}</th>
                <th>{t('issue.status')}</th><th>{t('due.label')}</th><th title={t('score.help')}>{t('score.label')}</th><th>{t('issue.assignee')}</th>{moveOptions && <th>{t('backlog.moveTo')}</th>}
              </tr>
            </thead>
            <tbody>
              {data.data.map((i) => (
                <tr key={i.id} className="clickable" onClick={() => onOpen(i.key)}>
                  <td dir="ltr" className="nowrap">{i.key}</td>
                  <td>{i.title}{i.subtasks?.total > 0 && <span className="muted small"> ({i.subtasks.done}/{i.subtasks.total})</span>}</td>
                  <td><TypeBadge type={i.type} /></td>
                  <td><PriorityBadge priority={i.priority} /></td>
                  <td><StatusBadge status={i.status} workflow={project.workflow} /></td>
                  <td className="nowrap"><DueBadge issue={i} compact /></td>
                  <td><ScoreBadge score={i.score} /></td>
                  <td><UserChip user={i.assignee} /></td>
                  {moveOptions && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <select className="move-select" value="" aria-label={t('backlog.moveTo')}
                        onChange={(e) => { const v = e.target.value; if (v) moveOptions.onMove(i.key, v === 'backlog' ? null : v); }}>
                        <option value="">{t('backlog.moveTo')}</option>
                        {moveOptions.current && <option value="backlog">{t('backlog.heading')}</option>}
                        {moveOptions.sprints.filter((s) => s.id !== moveOptions.current).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {paged && <Pagination pagination={data?.pagination} onPage={setPage} />}
    </div>
  );
}
