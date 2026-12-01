import { useState } from 'react';
import { del, patch } from '../../api/client.js';
import { useI18n } from '../../i18n/index.jsx';
import { ErrorBox, Field } from '../ui.jsx';

export default function SettingsTab({ project, canEdit, canDelete, onSaved, onDeleted }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ name: project.name, description: project.description || '' });
  const [state, setState] = useState({ error: null, saved: false, busy: false });
  const [typed, setTyped] = useState('');
  const [delError, setDelError] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    setState({ error: null, saved: false, busy: true });
    try {
      await patch(`/projects/${project.id}`, { name: form.name.trim(), description: form.description.trim() });
      setState({ error: null, saved: true, busy: false });
      onSaved();
    } catch (error) {
      setState({ error, saved: false, busy: false });
    }
  };

  const remove = async () => {
    setDelError(null);
    try {
      await del(`/projects/${project.id}`);
      onDeleted();
    } catch (err) {
      setDelError(err);
    }
  };

  return (
    <div className="narrow">
      <form className="card" onSubmit={save}>
        <h3>{t('settings.details')}</h3>
        <ErrorBox error={state.error} />
        {state.saved && <div className="alert alert-ok">{t('common.saved')}</div>}
        <Field label={t('projects.key')}><input value={project.key} disabled dir="ltr" /></Field>
        <Field label={t('projects.name')}><input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} disabled={!canEdit} required minLength={2} maxLength={100} /></Field>
        <Field label={t('projects.description')}><textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} disabled={!canEdit} rows={3} maxLength={2000} /></Field>
        {canEdit ? <button className="btn btn-primary" disabled={state.busy}>{t('common.save')}</button> : <p className="muted small">{t('settings.managerOnly')}</p>}
      </form>

      <div className="card">
        <h3>{t('settings.issueTypes')}</h3>
        <div className="chips">
          {project.issueTypes.map((x) => <span key={x.id} className="type-badge" style={x.color ? { borderColor: x.color, color: x.color } : undefined}>{x.name}</span>)}
        </div>
      </div>

      {canDelete && (
        <div className="card danger-zone">
          <h3>{t('settings.dangerZone')}</h3>
          <p>{t('settings.deleteWarning')}</p>
          <ErrorBox error={delError} />
          <Field label={t('settings.typeKey', { key: project.key })}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} dir="ltr" />
          </Field>
          <button type="button" className="btn btn-danger" disabled={typed.trim().toUpperCase() !== project.key} onClick={remove}>{t('settings.deleteProject')}</button>
        </div>
      )}
    </div>
  );
}
