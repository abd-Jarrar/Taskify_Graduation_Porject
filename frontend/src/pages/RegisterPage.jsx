import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { LanguageSwitch } from '../components/Layout.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

export default function RegisterPage() {
  const { register } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register(form.name.trim(), form.email.trim(), form.password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-lang"><LanguageSwitch /></div>
      <form className="card auth-card" onSubmit={submit}>
        <h1>Mini Jira</h1>
        <h2>{t('auth.registerTitle')}</h2>
        <ErrorBox error={error} />
        <Field label={t('auth.name')}>
          <input value={form.name} onChange={set('name')} required minLength={2} maxLength={100} autoComplete="name" autoFocus />
        </Field>
        <Field label={t('auth.email')}>
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="email" dir="ltr" />
        </Field>
        <Field label={t('auth.password')} hint={t('auth.passwordHint')}>
          <input type="password" value={form.password} onChange={set('password')} required minLength={8} maxLength={72} autoComplete="new-password" dir="ltr" />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t('common.loading') : t('auth.register')}</button>
        <p className="center">{t('auth.haveAccount')} <Link to="/login">{t('auth.login')}</Link></p>
      </form>
    </div>
  );
}
