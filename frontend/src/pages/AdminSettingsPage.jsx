import { useState } from 'react';
import { get, patch } from '../api/client.js';
import { useLoad } from '../api/hooks.js';
import AdminTabs from '../components/AdminTabs.jsx';
import { useSystemSettings } from '../components/SystemSettings.jsx';
import { ErrorBox, Field, Spinner } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

function SettingsForm({ initial }) {
  const { t } = useI18n();
  const { setSettings } = useSystemSettings();
  const [form, setForm] = useState(initial);
  const [state, setState] = useState({ error: null, saved: false, busy: false });
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setState((s) => ({ ...s, saved: false }));
  };

  const save = async (e) => {
    e.preventDefault();
    setState({ error: null, saved: false, busy: true });
    try {
      const next = await patch('/admin/settings', {
        systemName: form.systemName.trim(),
        allowRegistration: form.allowRegistration,
        maxSprintDays: Number(form.maxSprintDays),
      });
      setForm(next);
      setSettings(next); // the name in the header changes at once
      setState({ error: null, saved: true, busy: false });
    } catch (error) {
      setState({ error, saved: false, busy: false });
    }
  };

  return (
    <form className="card" onSubmit={save}>
      <ErrorBox error={state.error} />
      {state.saved && <div className="alert alert-ok" role="status">{t('common.saved')}</div>}
      <Field label={t('system.name')} hint={t('system.nameHint')}>
        <input value={form.systemName} onChange={(e) => set('systemName', e.target.value)} required minLength={2} maxLength={40} />
      </Field>
      <Field label={t('system.maxSprintDays')} hint={t('system.maxSprintDaysHint')}>
        <input type="number" value={form.maxSprintDays} onChange={(e) => set('maxSprintDays', e.target.value)} required min={1} max={90} step={1} dir="ltr" />
      </Field>
      <div>
        <label className="check">
          <input type="checkbox" checked={form.allowRegistration} onChange={(e) => set('allowRegistration', e.target.checked)} />
          <span>{t('system.allowRegistration')}</span>
        </label>
        <div className="field-hint">{t('system.allowRegistrationHint')}</div>
      </div>
      <div className="actions start">
        <button className="btn btn-primary" disabled={state.busy}>{t('common.save')}</button>
      </div>
    </form>
  );
}

/** System-wide settings. Every change is written to the audit log by the Identity Service. */
export default function AdminSettingsPage() {
  const { t } = useI18n();
  const { data, error, loading, reload } = useLoad(() => get('/admin/settings'), []);
  return (
    <div>
      <div className="page-head"><h1>{t('admin.settings')}</h1></div>
      <AdminTabs />
      <div className="narrow">
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data && <Spinner />}
        {data && <SettingsForm initial={data} />}
      </div>
    </div>
  );
}
