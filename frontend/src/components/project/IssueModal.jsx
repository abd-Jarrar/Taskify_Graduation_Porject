import { useEffect, useState } from 'react';
import { del, get, patch, post } from '../../api/client.js';
import { useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import AssigneeHint from './AssigneeHint.jsx';
import ActivityList from './ActivityList.jsx';
import CommentsSection from './CommentsSection.jsx';
import { ConfirmDialog, DueBadge, ErrorBox, Field, Modal, PriorityBadge, ScoreBadge, Spinner, StatusBadge, statusName, TypeBadge, UserChip } from '../ui.jsx';
import { nextStatuses, statusOf } from '../../lib/workflow.js';
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

/**
 * The statuses this person may move the issue to (the server's permissions.nextStatuses). The workflow's own
 * next steps come first; a Manager also sees the other statuses, under "skip to".
 */
function StatusMenu({ issue, workflow, disabled, onChange }) {
  const { t } = useI18n();
  const allowed = issue.permissions?.nextStatuses ?? [];
  const arrows = new Set(nextStatuses(workflow, issue.status));
  const opt = (key) => <option key={key} value={key}>{statusName(statusOf(workflow, key), t)}</option>;
  const steps = allowed.filter((k) => arrows.has(k));
  const skips = allowed.filter((k) => !arrows.has(k));
  return (
    <select value={issue.status} disabled={disabled || allowed.length === 0} onChange={(e) => onChange(e.target.value)}>
      {opt(issue.status)}
      {steps.length > 0 && <optgroup label={t('workflow.nextSteps')}>{steps.map(opt)}</optgroup>}
      {skips.length > 0 && <optgroup label={t('workflow.skipTo')}>{skips.map(opt)}</optgroup>}
    </select>
  );
}

/** Everything about one issue: view, edit (Manager), move (Manager / assignee), subtasks, delete (Manager). */
export default function IssueModal({ issueKey, project, members, onOpen, onClose, onChanged }) {
  const { t, formatDate } = useI18n();
  const [issue, setIssue] = useState(null);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'status'|'delete', ... }
  const [busy, setBusy] = useState(false);
  const [subtaskTitle, setSubtaskTitle] = useState('');

  const load = () => {
    setError(null);
    get(`/issues/${issueKey}`).then(setIssue).catch(setError);
  };
  useEffect(() => {
    setIssue(null);
    setEditing(false);
    setActionError(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueKey]);

  const run = async (fn) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      return true;
    } catch (err) {
      setActionError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (status, confirmed = false) => {
    setBusy(true);
    setActionError(null);
    try {
      setIssue(await patch(`/issues/${issueKey}/status`, { status, confirm: confirmed }));
      setConfirm(null);
      onChanged();
    } catch (err) {
      if (err.code === 'UNFINISHED_SUBTASKS') setConfirm({ kind: 'status', status, count: err.details?.unfinished ?? '' });
      else setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (confirmed = false) => {
    setBusy(true);
    setActionError(null);
    try {
      await del(`/issues/${issueKey}`, confirmed ? { confirm: 'true' } : undefined);
      onChanged();
      onClose();
    } catch (err) {
      if (err.code === 'HAS_SUBTASKS') setConfirm({ kind: 'delete', count: err.details?.subtasks ?? '' });
      else setActionError(err);
      setBusy(false);
    }
  };

  const addSubtask = async (e) => {
    e.preventDefault();
    if (!subtaskTitle.trim()) return;
    const ok = await run(async () => {
      await post(`/issues/${issueKey}/subtasks`, { title: subtaskTitle.trim() });
      setSubtaskTitle('');
      load();
      onChanged();
    });
    return ok;
  };

  if (error) {
    return (
      <Modal title={issueKey} onClose={onClose}>
        <ErrorBox error={error} />
      </Modal>
    );
  }
  if (!issue) {
    return (
      <Modal title={issueKey} onClose={onClose}>
        <Spinner />
      </Modal>
    );
  }
  const perms = issue.permissions;

  return (
    <Modal title={issue.key} onClose={onClose} wide>
      <ErrorBox error={actionError} />
      {issue.parent && (
        <p className="muted small">
          {t('issue.parent')}: <button type="button" className="link-btn" onClick={() => onOpen(issue.parent.key)}><span dir="ltr">{issue.parent.key}</span> {issue.parent.title}</button>
        </p>
      )}

      {editing ? (
        <EditForm issue={issue} project={project} members={members} perms={perms} onCancel={() => setEditing(false)}
          onSaved={(updated) => { setIssue((cur) => ({ ...cur, ...updated, subtasks: cur.subtasks, progress: cur.progress, permissions: cur.permissions, parent: cur.parent })); setEditing(false); onChanged(); load(); }} />
      ) : (
        <>
          <h3 className="issue-title">{issue.title}</h3>
          <div className="meta-row">
            <TypeBadge type={issue.type} />
            <PriorityBadge priority={issue.priority} />
            <StatusBadge status={issue.status} workflow={project.workflow} />
          </div>
          <p className="description">{issue.description || <span className="muted">{t('issue.noDescription')}</span>}</p>
          <dl className="props">
            <dt>{t('issue.assignee')}</dt><dd><UserChip user={issue.assignee} /></dd>
            <dt>{t('issue.reporter')}</dt><dd><UserChip user={issue.reporter} /></dd>
            <dt>{t('due.label')}</dt><dd><DueBadge issue={issue} /></dd>
            {issue.score && <><dt>{t('score.label')}</dt><dd><ScoreBadge score={issue.score} explain /></dd></>}
            <dt>{t('issue.created')}</dt><dd>{formatDate(issue.createdAt)}</dd>
            <dt>{t('issue.updated')}</dt><dd>{formatDate(issue.updatedAt)}</dd>
          </dl>
          <div className="actions start">
            {perms.canChangeStatus && (
              <label className="inline-field">
                <span>{t('issue.status')}</span>
                <StatusMenu issue={issue} workflow={project.workflow} disabled={busy} onChange={changeStatus} />
              </label>
            )}
            {perms.canEdit && <button type="button" className="btn" onClick={() => setEditing(true)}>{t('common.edit')}</button>}
            {perms.canDelete && <button type="button" className="btn btn-danger" onClick={() => remove(false)} disabled={busy}>{t('common.delete')}</button>}
          </div>
        </>
      )}

      {!issue.parent && (
        <section className="subtasks">
          <h4>
            {t('issue.subtasks')}
            {issue.progress?.total > 0 && <span className="muted"> · {t('issue.progress', { done: issue.progress.done, total: issue.progress.total })}</span>}
          </h4>
          {issue.progress?.total > 0 && (
            <div className="progress"><div style={{ width: `${Math.round((issue.progress.done / issue.progress.total) * 100)}%` }} /></div>
          )}
          {issue.subtasks.length === 0 && <p className="muted small">{t('issue.noSubtasks')}</p>}
          <ul className="subtask-list">
            {issue.subtasks.map((s) => (
              <li key={s.key}>
                <button type="button" className="link-btn" onClick={() => onOpen(s.key)}><span dir="ltr">{s.key}</span> {s.title}</button>
                <DueBadge issue={s} compact />
                <StatusBadge status={s.status} workflow={project.workflow} />
                <UserChip user={s.assignee} />
              </li>
            ))}
          </ul>
          {perms.canCreateSubtask && (
            <form className="inline-form" onSubmit={addSubtask}>
              <input value={subtaskTitle} onChange={(e) => setSubtaskTitle(e.target.value)} placeholder={t('issue.subtaskTitle')} maxLength={200} />
              <button className="btn" disabled={busy || !subtaskTitle.trim()}>{t('issue.addSubtask')}</button>
            </form>
          )}
        </section>
      )}

      <CommentsSection issueKey={issue.key} members={members} canComment={perms.canComment} />
      <IssueHistory issueKey={issue.key} />

      {confirm?.kind === 'status' && (
        <ConfirmDialog
          title={t('issue.unfinishedTitle')}
          message={t('issue.unfinishedMessage', { n: confirm.count })}
          confirmLabel={t('issue.finishAnyway')}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => changeStatus(confirm.status, true)}
        />
      )}
      {confirm?.kind === 'delete' && (
        <ConfirmDialog
          danger
          title={t('issue.deleteTitle')}
          message={t('issue.deleteWithSubtasks', { n: confirm.count })}
          confirmLabel={t('common.delete')}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => remove(true)}
        />
      )}
    </Modal>
  );
}

function EditForm({ issue, project, members, perms, onCancel, onSaved }) {
  const { t } = useI18n();
  const [form, setForm] = useState({
    title: issue.title,
    description: issue.description || '',
    priority: issue.priority,
    typeId: issue.type?.id || '',
    assigneeId: issue.assignee?.id || '',
    dueDate: issue.dueDate || '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const isSubtask = Boolean(issue.parent);
  const standalone = project.issueTypes.filter((x) => x.category === 'STANDALONE');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { title: form.title.trim(), description: form.description, priority: form.priority };
    if (!isSubtask && form.typeId !== issue.type?.id) body.typeId = form.typeId;
    if (perms.canAssign && form.assigneeId !== (issue.assignee?.id || '')) body.assigneeId = form.assigneeId || null;
    if (form.dueDate !== (issue.dueDate || '')) body.dueDate = form.dueDate || null; // empty clears it
    try {
      onSaved(await patch(`/issues/${issue.key}`, body));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <ErrorBox error={error} />
      <Field label={t('issue.title')}><input value={form.title} onChange={set('title')} required maxLength={200} autoFocus /></Field>
      <Field label={t('issue.description')}><textarea value={form.description} onChange={set('description')} rows={5} maxLength={20000} /></Field>
      <div className="form-row">
        <Field label={t('issue.priority')}>
          <select value={form.priority} onChange={set('priority')}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}</select>
        </Field>
        <Field label={t('due.label')}>
          <input type="date" value={form.dueDate} onChange={set('dueDate')} />
        </Field>
        {!isSubtask && (
          <Field label={t('issue.type')}>
            <select value={form.typeId} onChange={set('typeId')}>{standalone.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </Field>
        )}
        {perms.canAssign && (
          <Field label={t('issue.assignee')}>
            <select value={form.assigneeId} onChange={set('assigneeId')}>
              <option value="">{t('issue.unassigned')}</option>
              {members.filter((m) => m.user.isActive !== false || m.userId === issue.assignee?.id).map((m) => <option key={m.userId} value={m.userId}>{m.user.name || m.userId}</option>)}
            </select>
            <AssigneeHint projectId={project.id} value={form.assigneeId} onPick={(id) => setForm((f) => ({ ...f, assigneeId: id }))} />
          </Field>
        )}
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel}>{t('common.cancel')}</button>
        <button className="btn btn-primary" disabled={busy}>{t('common.save')}</button>
      </div>
    </form>
  );
}

/** The "History" section of an issue: its activity log, loaded when opened. */
function IssueHistory({ issueKey }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { data, error, loading, reload } = useLoad(
    () => (open ? get(`/issues/${issueKey}/activity`, { pageSize: 50 }) : Promise.resolve(null)), [issueKey, open],
  );
  return (
    <section className="comments history">
      <h4>
        <button type="button" className="link-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {t('activity.history')} {open ? '▾' : '▸'}
        </button>
      </h4>
      {open && <ErrorBox error={error} onRetry={reload} />}
      {open && loading && !data && <Spinner />}
      {open && data && <ActivityList items={data.data} />}
    </section>
  );
}
