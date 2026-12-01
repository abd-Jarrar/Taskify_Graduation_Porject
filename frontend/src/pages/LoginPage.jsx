import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { LanguageSwitch } from '../components/Layout.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

export default function LoginPage() {
  const { login } = useAuth();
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
    <div className="auth-page">
      <div className="auth-lang"><LanguageSwitch /></div>
      <form className="card auth-card" onSubmit={submit}>
        <h1>Mini Jira</h1>
        <h2>{t('auth.loginTitle')}</h2>
        <ErrorBox error={error} />
        <Field label={t('auth.email')}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus dir="ltr" />
        </Field>
        <Field label={t('auth.password')}>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" dir="ltr" />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t('common.loading') : t('auth.login')}</button>
        <p className="center">{t('auth.noAccount')} <Link to="/register">{t('auth.register')}</Link></p>
      </form>
    </div>
  );
}
