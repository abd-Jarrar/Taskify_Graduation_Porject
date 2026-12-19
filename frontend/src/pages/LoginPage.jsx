import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import { useSystemSettings } from '../components/SystemSettings.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const { allowRegistration } = useSystemSettings();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      const from = location.state?.from;
      navigate(from ? `${from.pathname}${from.search || ''}` : '/', { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t('auth.welcomeBack')} subtitle={t('auth.loginSub')}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label={t('auth.email')}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus dir="ltr" placeholder="name@example.com" />
        </Field>
        <Field label={t('auth.password')}>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" dir="ltr" placeholder="••••••••" />
        </Field>
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? t('common.loading') : t('auth.login')}</button>
      </form>
      {allowRegistration && <p className="auth-alt">{t('auth.noAccount')} <Link to="/register">{t('auth.register')}</Link></p>}
    </AuthLayout>
  );
}
