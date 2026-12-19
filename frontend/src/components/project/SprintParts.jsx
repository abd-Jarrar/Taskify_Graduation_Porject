import { useState } from 'react';
import { del, patch, post } from '../../api/client.js';
import { useI18n } from '../../i18n/index.jsx';
import { addDays, formatDay, toDayString } from '../../lib/dates.js';
import { useSystemSettings } from '../SystemSettings.jsx';
import { ConfirmDialog, ErrorBox, Field, Modal } from '../ui.jsx';

export const useDay = () => {
  const { lang } = useI18n();
  const locale = lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB';
  return (day) => formatDay(day, locale);
};

/** "Dec 1 – Dec 14" with the Overdue / Extended badges. */
export function SprintDates({ sprint }) {
  const { t } = useI18n();
  const day = useDay();
  return (
    <span className="sprint-dates">
      <span>{day(sprint.startDate)} – {day(sprint.endDate)}</span>
      {sprint.overdue && <span className="badge badge-red">{t('sprint.overdue')}</span>}
      {sprint.extended && <span className="badge badge-amber" title={t('sprint.extendedHint', { n: sprint.extendedCount })}>{t('sprint.extended')}</span>}
    </span>
  );
}

export function SprintStatusBadge({ status }) {
  const { t } = useI18n();
  const cls = status === 'ACTIVE' ? 'badge-green' : status === 'COMPLETED' ? 'badge-gray' : 'badge-blue';
  return <span className={`badge ${cls}`}>{t(`sprint.status.${status}`)}</span>;
}

/** Create (no `sprint`) or edit a sprint. Dates of an active sprint are locked (use Extend). */
export function SprintFormModal({ projectId, sprint, onClose, onSaved }) {
  const { t } = useI18n();
  const { maxSprintDays } = useSystemSettings();
  const today = toDayString();
  const [form, setForm] = useState({
    name: sprint?.name ?? '',
    goal: sprint?.goal ?? '',
    startDate: sprint?.startDate ?? today,
    endDate: sprint?.endDate ?? addDays(today, Math.min(14, maxSprintDays) - 1),
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const locked = sprint && sprint.status !== 'PLANNED';
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { name: form.name.trim(), goal: form.goal.trim() };
      if (!locked) Object.assign(body, { startDate: form.startDate, endDate: form.endDate });
      if (sprint) await patch(`/projects/${projectId}/sprints/${sprint.id}`, body);
      else await post(`/projects/${projectId}/sprints`, body);
      onSaved();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Modal title={sprint ? t('sprint.edit') : t('sprint.create')} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label={t('sprint.name')}><input value={form.name} onChange={set('name')} required maxLength={100} autoFocus /></Field>
        <Field label={t('sprint.goal')}><textarea value={form.goal} onChange={set('goal')} rows={3} maxLength={1000} /></Field>
        <div className="form-row">
          <Field label={t('sprint.startDate')}><input type="date" value={form.startDate} onChange={set('startDate')} required disabled={locked} /></Field>
          <Field label={t('sprint.endDate')} hint={locked ? t('sprint.datesLocked') : t('sprint.maxDays', { n: maxSprintDays })}>
            <input type="date" value={form.endDate} onChange={set('endDate')} required disabled={locked} min={form.startDate} />
          </Field>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" disabled={busy || !form.name.trim()}>{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ExtendSprintModal({ projectId, sprint, onClose, onDone }) {
  const { t } = useI18n();
  const day = useDay();
  const [endDate, setEndDate] = useState(addDays(sprint.endDate > toDayString() ? sprint.endDate : toDayString(), 4));
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post(`/projects/${projectId}/sprints/${sprint.id}/extend`, { endDate, reason: reason.trim() });
      onDone();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <Modal title={t('sprint.extendTitle', { name: sprint.name })} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <p className="muted">{t('sprint.currentEnd', { date: day(sprint.endDate) })}</p>
        <Field label={t('sprint.newEnd')}><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required min={addDays(sprint.endDate, 1)} /></Field>
        <Field label={t('sprint.reason')}><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} /></Field>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{t('sprint.extend')}</button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * The Manager's buttons for one sprint: Start (planned), Complete + Extend (active), Edit, Delete (planned).
 * Everything the server refuses (another sprint active, empty sprint, ...) shows as an error message.
 */
export function SprintActions({ projectId, sprint, onChanged, onEdit }) {
  const { t } = useI18n();
  const [dialog, setDialog] = useState(null); // 'complete' | 'extend' | 'delete'
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setDialog(null);
      onChanged();
    } catch (err) {
      setError(err);
      setDialog(null);
    } finally {
      setBusy(false);
    }
  };
  const base = `/projects/${projectId}/sprints/${sprint.id}`;
  const unfinished = sprint.issueCount - sprint.doneCount;

  return (
    <>
      <div className="sprint-actions">
        {sprint.status === 'PLANNED' && <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => run(() => post(`${base}/start`))}>{t('sprint.start')}</button>}
        {sprint.status === 'ACTIVE' && <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => setDialog('complete')}>{t('sprint.complete')}</button>}
        {sprint.status === 'ACTIVE' && <button type="button" className="btn btn-small" disabled={busy} onClick={() => setDialog('extend')}>{t('sprint.extend')}</button>}
        {sprint.status !== 'COMPLETED' && <button type="button" className="btn btn-small" onClick={onEdit}>{t('common.edit')}</button>}
        {sprint.status === 'PLANNED' && <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => setDialog('delete')}>{t('common.delete')}</button>}
      </div>
      <ErrorBox error={error} />
      {dialog === 'complete' && (
        <ConfirmDialog title={t('sprint.completeTitle', { name: sprint.name })} busy={busy}
          message={t('sprint.completeMessage', { done: sprint.doneCount, unfinished })}
          confirmLabel={t('sprint.complete')} onCancel={() => setDialog(null)} onConfirm={() => run(() => post(`${base}/complete`))} />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog danger title={t('sprint.deleteTitle')} busy={busy} message={t('sprint.deleteMessage')}
          confirmLabel={t('common.delete')} onCancel={() => setDialog(null)}
          onConfirm={() => run(() => del(base))} />
      )}
      {dialog === 'extend' && <ExtendSprintModal projectId={projectId} sprint={sprint} onClose={() => setDialog(null)} onDone={() => { setDialog(null); onChanged(); }} />}
    </>
  );
}
