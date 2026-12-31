import { useState } from 'react';
import { post } from '../../api/client.js';
import { useI18n } from '../../i18n/index.jsx';
import AssigneeHint from './AssigneeHint.jsx';
import { ErrorBox, Field, Modal } from '../ui.jsx';
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

/** The "new issue" form, shared by the Board and the Issues list. */
export default function CreateIssueModal({ project, members, canAssign, onClose, onCreated }) {
  const { t } = useI18n();
  const standalone = project.issueTypes.filter((x) => x.category === 'STANDALONE');
  // New issues start in the workflow's start status; only a Manager may pick another one.
  const isManager = project.myRole === 'MANAGER';
  const { statuses, start } = project.workflow;
  const [form, setForm] = useState({
    title: '', description: '', typeId: standalone.find((x) => x.name === 'Task')?.id || standalone[0]?.id || '',
    priority: 'MEDIUM', status: start, assigneeId: '', dueDate: '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { title: form.title.trim(), description: form.description, typeId: form.typeId, priority: form.priority };
    if (isManager && form.status !== start) body.status = form.status;
    if (form.dueDate) body.dueDate = form.dueDate;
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
          <Field label={t('due.label')}>
            <input type="date" value={form.dueDate} onChange={set('dueDate')} />
          </Field>
          {isManager && (
            <Field label={t('issue.status')}>
              <select value={form.status} onChange={set('status')}>{statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select>
            </Field>
          )}
          {canAssign && (
            <Field label={t('issue.assignee')}>
              <select value={form.assigneeId} onChange={set('assigneeId')}>
                <option value="">{t('issue.unassigned')}</option>
                {members.filter((m) => m.user.isActive !== false).map((m) => <option key={m.userId} value={m.userId}>{m.user.name || m.userId}</option>)}
              </select>
              <AssigneeHint projectId={project.id} value={form.assigneeId} onPick={(id) => setForm((f) => ({ ...f, assigneeId: id }))} />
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
