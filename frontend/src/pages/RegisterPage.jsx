import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import { useSystemSettings } from '../components/SystemSettings.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

export default function RegisterPage() {
  const { register } = useAuth();
  const { allowRegistration } = useSystemSettings();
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

  if (!allowRegistration) {
    return (
      <AuthLayout title={t('auth.registerTitle')} subtitle={t('err.REGISTRATION_CLOSED')}>
        <p className="auth-alt">{t('auth.haveAccount')} <Link to="/login">{t('auth.login')}</Link></p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('auth.registerTitle')} subtitle={t('auth.registerSub')}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label={t('auth.name')}>
          <input value={form.name} onChange={set('name')} required minLength={2} maxLength={100} autoComplete="name" autoFocus />
        </Field>
        <Field label={t('auth.email')}>
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="email" dir="ltr" placeholder="name@example.com" />
        </Field>
        <Field label={t('auth.password')} hint={t('auth.passwordHint')}>
          <input type="password" value={form.password} onChange={set('password')} required minLength={8} maxLength={72} autoComplete="new-password" dir="ltr" placeholder="••••••••" />
        </Field>
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? t('common.loading') : t('auth.register')}</button>
      </form>
      <p className="auth-alt">{t('auth.haveAccount')} <Link to="/login">{t('auth.login')}</Link></p>
    </AuthLayout>
  );
}
