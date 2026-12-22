import { useEffect, useState } from 'react';
import { del, get, patch, put } from '../../api/client.js';
import { useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import { fromServer, removedKeys, toPayload, validateWorkflow } from '../../lib/workflow.js';
import WorkflowEditor from '../WorkflowEditor.jsx';
import { ErrorBox, Field } from '../ui.jsx';

/**
 * The project's workflow map. Everyone sees it; the Manager edits it. Renamed statuses keep their issues.
 * When a status that is removed still has issues, the Manager picks where they go (the server asks for a
 * replacement for every removed status; the Issue Service moves the issues a moment after saving).
 */
function WorkflowCard({ project, canEdit, onSaved }) {
  const { t } = useI18n();
  const saved = project.workflow;
  const [draft, setDraft] = useState(() => fromServer(saved));
  const [replace, setReplace] = useState({});
  const [state, setState] = useState({ error: null, saved: false, busy: false });
  useEffect(() => { setDraft(fromServer(saved)); setReplace({}); }, [saved]);

  // Issue counts per status, so the Manager knows what a removal affects.
  const { data: dash } = useLoad(() => get(`/projects/${project.id}/dashboard`), [project.id, saved]);
  const counts = dash ? Object.fromEntries(dash.byStatus.map((b) => [b.status.key, b.count])) : undefined;

  const removed = removedKeys(saved, draft);
  const nameOf = (key) => saved.statuses.find((s) => s.key === key)?.name ?? key;
  const fallback = draft.statuses.find((s) => s.ref === draft.start)?.ref ?? draft.statuses[0]?.ref;
  const replacements = Object.fromEntries(removed.map((k) => [k, draft.statuses.some((s) => s.ref === replace[k]) ? replace[k] : fallback]));
  const dirty = JSON.stringify(toPayload(draft)) !== JSON.stringify(toPayload(fromServer(saved)));
  const problems = validateWorkflow(draft);

  const save = async () => {
    setState({ error: null, saved: false, busy: true });
    try {
      await put(`/projects/${project.id}/workflow`, toPayload(draft, replacements));
      setState({ error: null, saved: true, busy: false });
      onSaved();
    } catch (error) {
      setState({ error, saved: false, busy: false });
    }
  };

  return (
    <div className="card wf-card">
      <h3>{t('workflow.title')}</h3>
      <p className="muted small">{canEdit ? t('workflow.settingsHint') : t('workflow.viewHint')}</p>
      <ErrorBox error={state.error} />
      {state.saved && <div className="alert alert-ok">{t('common.saved')}</div>}
      <WorkflowEditor value={draft} onChange={(v) => { setDraft(v); setState((x) => ({ ...x, saved: false })); }} readOnly={!canEdit} counts={counts} />
      {canEdit && removed.length > 0 && (
        <>
          <p className="field-label">{t('workflow.replaceTitle')}</p>
          <div className="wf-replace">
            {removed.map((k) => (
              <label key={k} className="contents">
                <span>{t('workflow.replaceFrom', { name: nameOf(k), n: counts?.[k] ?? '?' })}</span>
                <select value={replacements[k]} onChange={(e) => setReplace((r) => ({ ...r, [k]: e.target.value }))}>
                  {draft.statuses.map((s) => <option key={s.ref} value={s.ref}>{s.name}</option>)}
                </select>
              </label>
            ))}
          </div>
        </>
      )}
      {canEdit && (
        <div className="actions start">
          <button type="button" className="btn btn-primary" disabled={!dirty || problems.length > 0 || state.busy} onClick={save}>{t('workflow.save')}</button>
          {dirty && <button type="button" className="btn" disabled={state.busy} onClick={() => { setDraft(fromServer(saved)); setReplace({}); }}>{t('workflow.discard')}</button>}
        </div>
      )}
    </div>
  );
}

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
    <div className="settings-page">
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

      <WorkflowCard project={project} canEdit={canEdit} onSaved={onSaved} />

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
