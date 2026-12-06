import { useEffect, useState } from 'react';
import { get, patch } from '../../api/client.js';
import { useDebounced, useLoad } from '../../api/hooks.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import Icon from '../Icon.jsx';
import CreateIssueModal from './CreateIssueModal.jsx';
import { SprintActions, SprintDates } from './SprintParts.jsx';
import { Avatar, ConfirmDialog, EmptyState, ErrorBox, PriorityIcon, Spinner, TypeBadge } from '../ui.jsx';

const COLUMNS = ['TODO', 'IN_PROGRESS', 'DONE'];

/**
 * Kanban board. Drag a card to another column to change its status (same rules as the status menu in
 * the issue window: a Manager moves any card, a Developer only the cards assigned to them).
 * The card moves at once and goes back if the server refuses. Every card also has a "move to" menu,
 * for keyboards and touch screens where dragging is awkward.
 */
export default function BoardTab({ project, members, canCreate, canAssign, canManage, refreshKey, onOpen, onChanged, onGoBacklog }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [priority, setPriority] = useState('');
  const [typeId, setTypeId] = useState('');
  const [assignee, setAssignee] = useState('');
  const [includeSubtasks, setIncludeSubtasks] = useState(false);
  const q = useDebounced(search);

  const { data, error, loading, reload } = useLoad(
    () => get(`/projects/${project.id}/issues/board`, {
      search: q, priority, typeId, assignee, includeSubtasks: includeSubtasks ? 'true' : undefined,
    }),
    [project.id, q, priority, typeId, assignee, includeSubtasks, refreshKey],
  );

  // Local copy of the columns so a card can move before the server answers.
  const [columns, setColumns] = useState(null);
  useEffect(() => {
    if (data) setColumns(data.columns);
  }, [data]);

  const [dragKey, setDragKey] = useState(null);
  const [overColumn, setOverColumn] = useState(null);
  const [moveError, setMoveError] = useState(null);
  const [confirm, setConfirm] = useState(null); // { key, to, count }
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);

  const canMove = (issue) =>
    project.myRole === 'MANAGER' || (project.myRole === 'DEVELOPER' && issue.assignee?.id === user.id);

  const locate = (cols, key) => {
    for (const s of COLUMNS) {
      const issue = cols[s].issues.find((i) => i.key === key);
      if (issue) return { from: s, issue };
    }
    return null;
  };

  const applyMove = (cols, key, to) => {
    const found = locate(cols, key);
    if (!found || found.from === to) return cols;
    const next = { ...cols };
    next[found.from] = { total: cols[found.from].total - 1, issues: cols[found.from].issues.filter((i) => i.key !== key) };
    next[to] = { total: cols[to].total + 1, issues: [{ ...found.issue, status: to }, ...cols[to].issues] };
    return next;
  };

  const move = async (key, to, confirmed = false) => {
    if (!columns) return;
    const before = columns;
    const found = locate(before, key);
    if (!found || found.from === to || !canMove(found.issue)) return;
    setMoveError(null);
    setColumns(applyMove(before, key, to));
    setBusy(true);
    try {
      await patch(`/issues/${key}/status`, { status: to, confirm: confirmed });
      setConfirm(null);
      onChanged(); // refreshes the board in the background so counts and order are the server's
    } catch (err) {
      setColumns(before);
      if (err.code === 'UNFINISHED_SUBTASKS') setConfirm({ key, to, count: err.details?.unfinished ?? '' });
      else setMoveError(err);
    } finally {
      setBusy(false);
    }
  };

  const activeFilters = q || priority || typeId || assignee || includeSubtasks;
  const clear = () => { setSearch(''); setPriority(''); setTypeId(''); setAssignee(''); setIncludeSubtasks(false); };

  // With sprints the board shows only the active sprint; with none, it explains what to do.
  if (data && !data.sprint) {
    return (
      <EmptyState icon="board" title={t('board.noSprint')}>
        {canManage ? t('board.noSprintManager') : t('board.noSprintMember')}
        {canManage && <div><button type="button" className="btn btn-primary" onClick={onGoBacklog}>{t('board.goBacklog')}</button></div>}
      </EmptyState>
    );
  }

  return (
    <div>
      {data?.sprint && (
        <div className="sprint-banner">
          <div>
            <strong>{data.sprint.name}</strong> <SprintDates sprint={data.sprint} />
            {data.sprint.goal && <div className="muted small">{data.sprint.goal}</div>}
          </div>
          <div className="sprint-side">
            <span className="muted small">{t('sprint.progress', { done: data.sprint.doneCount, total: data.sprint.issueCount })}</span>
            {canManage && <SprintActions projectId={project.id} sprint={data.sprint} onChanged={onChanged} onEdit={onGoBacklog} />}
          </div>
        </div>
      )}
      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" size={16} />
          <input type="search" placeholder={t('issues.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label={t('issue.assignee')}>
          <option value="">{t('issues.anyAssignee')}</option>
          <option value="me">{t('issues.assignedToMe')}</option>
          <option value="unassigned">{t('issue.unassigned')}</option>
          {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name || m.userId}</option>)}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label={t('issue.priority')}>
          <option value="">{t('board.anyPriority')}</option>
          {['HIGH', 'MEDIUM', 'LOW'].map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
        </select>
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)} aria-label={t('issue.type')}>
          <option value="">{t('issues.allTypes')}</option>
          {project.issueTypes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={includeSubtasks} onChange={(e) => setIncludeSubtasks(e.target.checked)} />{t('issues.showSubtasks')}</label>
        {activeFilters ? <button type="button" className="link-btn" onClick={clear}>{t('issues.clearFilters')}</button> : null}
        {canCreate && <button type="button" className="btn btn-primary btn-push" onClick={() => setCreating(true)}><Icon name="plus" size={16} />{t('issue.create')}</button>}
      </div>

      <ErrorBox error={error} onRetry={reload} />
      <ErrorBox error={moveError} />
      {loading && !columns && <Spinner />}

      {columns && (
        <div className="board">
          {COLUMNS.map((status) => {
            const col = columns[status];
            const hidden = col.total - col.issues.length;
            return (
              <section
                key={status}
                className={`board-col col-${status} ${overColumn === status ? 'over' : ''}`}
                onDragOver={(e) => {
                  if (!dragKey) return;
                  const src = locate(columns, dragKey);
                  if (src && src.from !== status) {
                    e.preventDefault();
                    setOverColumn(status);
                  }
                }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverColumn(null); }}
                onDrop={(e) => {
                  e.preventDefault();
                  const key = dragKey || e.dataTransfer.getData('text/plain');
                  setOverColumn(null);
                  setDragKey(null);
                  if (key) move(key, status);
                }}
              >
                <header className="board-col-head">
                  <span className="col-dot" />
                  <h3>{t(`status.${status}`)}</h3>
                  <span className="count">{col.total}</span>
                </header>
                <div className="board-cards">
                  {col.issues.length === 0 && <div className="board-empty">{activeFilters ? t('board.noMatch') : t('board.emptyColumn')}</div>}
                  {col.issues.map((i) => {
                    const movable = canMove(i);
                    return (
                      <article
                        key={i.key}
                        className={`card-issue ${movable ? 'movable' : ''} ${dragKey === i.key ? 'dragging' : ''}`}
                        draggable={movable && !busy}
                        onDragStart={(e) => {
                          setDragKey(i.key);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', i.key);
                        }}
                        onDragEnd={() => { setDragKey(null); setOverColumn(null); }}
                        onClick={() => onOpen(i.key)}
                      >
                        <div className="card-issue-top">
                          <span className="issue-key" dir="ltr">{i.key}</span>
                          <TypeBadge type={i.type} />
                        </div>
                        <div className="card-issue-title">{i.title}</div>
                        {i.parentKey && <div className="muted small" dir="ltr"><Icon name="subtask" size={12} /> {i.parentKey}</div>}
                        <div className="card-issue-foot">
                          <PriorityIcon priority={i.priority} />
                          {i.subtasks?.total > 0 && (
                            <span className="subtask-count" title={t('issue.subtasks')}><Icon name="subtask" size={12} />{i.subtasks.done}/{i.subtasks.total}</span>
                          )}
                          <span className="grow" />
                          {movable && (
                            <select
                              className="move-select"
                              value={status}
                              aria-label={t('board.moveTo')}
                              title={t('board.moveTo')}
                              disabled={busy}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => move(i.key, e.target.value)}
                            >
                              {COLUMNS.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
                            </select>
                          )}
                          {i.assignee ? <span title={i.assignee.name}><Avatar user={i.assignee} size={24} /></span> : <span className="avatar-empty" title={t('issue.unassigned')} />}
                        </div>
                      </article>
                    );
                  })}
                  {hidden > 0 && <div className="board-more">{t('board.more', { n: hidden })}</div>}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {columns && project.myRole === 'VIEWER' && <p className="muted small">{t('board.viewerHint')}</p>}
      {columns && project.myRole === 'DEVELOPER' && <p className="muted small">{t('board.developerHint')}</p>}

      {creating && (
        <CreateIssueModal project={project} members={members} canAssign={canAssign} onClose={() => setCreating(false)}
          onCreated={(created) => { setCreating(false); onChanged(); onOpen(created.key); }} />
      )}
      {confirm && (
        <ConfirmDialog
          title={t('issue.unfinishedTitle')}
          message={t('issue.unfinishedMessage', { n: confirm.count })}
          confirmLabel={t('issue.finishAnyway')}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => move(confirm.key, confirm.to, true)}
        />
      )}
    </div>
  );
}
