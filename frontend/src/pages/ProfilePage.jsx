import { useState } from 'react';
import { patch, put } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ErrorBox, Field, RoleBadge } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const { t } = useI18n();
  const [name, setName] = useState(user.name);
  const [nameState, setNameState] = useState({ error: null, saved: false, busy: false });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwState, setPwState] = useState({ error: null, saved: false, busy: false });

  const saveName = async (e) => {
    e.preventDefault();
    setNameState({ error: null, saved: false, busy: true });
    try {
      setUser(await patch('/users/me', { name: name.trim() }));
      setNameState({ error: null, saved: true, busy: false });
    } catch (error) {
      setNameState({ error, saved: false, busy: false });
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setPwState({ error: null, saved: false, busy: true });
    try {
      await put('/users/me/password', pw);
      setPw({ currentPassword: '', newPassword: '' });
      setPwState({ error: null, saved: true, busy: false });
    } catch (error) {
      setPwState({ error, saved: false, busy: false });
    }
  };

  return (
    <div className="narrow">
      <h1>{t('profile.title')}</h1>
      <form className="card" onSubmit={saveName}>
        <p dir="ltr" className="muted">{user.email} <RoleBadge role={user.globalRole} /></p>
        <ErrorBox error={nameState.error} />
        {nameState.saved && <div className="alert alert-ok">{t('common.saved')}</div>}
        <Field label={t('auth.name')}>
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={100} />
        </Field>
        <button className="btn btn-primary" disabled={nameState.busy || name.trim() === user.name}>{t('common.save')}</button>
      </form>

      <form className="card" onSubmit={savePassword}>
        <h2>{t('profile.changePassword')}</h2>
        <ErrorBox error={pwState.error} />
        {pwState.saved && <div className="alert alert-ok">{t('profile.passwordChanged')}</div>}
        <Field label={t('profile.currentPassword')}>
          <input type="password" value={pw.currentPassword} onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))} required autoComplete="current-password" dir="ltr" />
        </Field>
        <Field label={t('profile.newPassword')} hint={t('auth.passwordHint')}>
          <input type="password" value={pw.newPassword} onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))} required minLength={8} maxLength={72} autoComplete="new-password" dir="ltr" />
        </Field>
        <button className="btn btn-primary" disabled={pwState.busy}>{t('profile.changePassword')}</button>
      </form>
    </div>
  );
}
