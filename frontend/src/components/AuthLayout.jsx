import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';
import { LanguageSwitch } from './Layout.jsx';
import Logo from './Logo.jsx';
import { useSystemSettings } from './SystemSettings.jsx';

/** Split screen for login and sign up: brand panel on one side, the form on the other. */
export default function AuthLayout({ title, subtitle, children }) {
  const { t } = useI18n();
  const { systemName } = useSystemSettings();
  const features = [
    ['board', t('auth.feat1')],
    ['users', t('auth.feat2')],
    ['bell', t('auth.feat3')],
  ];
  return (
    <div className="auth-split">
      <aside className="auth-brand">
        <Logo size={38} />
        <div className="auth-brand-body">
          <h2>{t('auth.tagline')}</h2>
          <p>{t('auth.taglineSub')}</p>
          <ul>
            {features.map(([icon, text]) => (
              <li key={icon}><span className="feat-icon"><Icon name={icon} size={18} /></span>{text}</li>
            ))}
          </ul>
        </div>
        <small>© {systemName}</small>
      </aside>
      <section className="auth-form-side">
        <div className="auth-lang"><LanguageSwitch /></div>
        <div className="auth-box">
          <div className="auth-box-logo"><Logo size={34} /></div>
          <h1>{title}</h1>
          <p className="auth-sub">{subtitle}</p>
          {children}
        </div>
      </section>
    </div>
  );
}
