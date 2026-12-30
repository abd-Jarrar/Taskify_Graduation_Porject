import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';
import Logo from './Logo.jsx';
import NotificationBell from './NotificationBell.jsx';
import { useSystemSettings } from './SystemSettings.jsx';
import { Avatar } from './ui.jsx';

export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <button type="button" className="btn btn-small btn-ghost" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} title={t('nav.language')}>
      <Icon name="globe" size={15} />{lang === 'ar' ? 'English' : 'العربية'}
    </button>
  );
}

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const { systemName } = useSystemSettings();
  const { t } = useI18n();
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand" aria-label={systemName}><Logo size={30} /></Link>
        <nav className="topnav">
          <NavLink to="/" end><Icon name="folder" size={16} />{t('nav.projects')}</NavLink>
          <NavLink to="/my-tasks"><Icon name="check" size={16} />{t('nav.myTasks')}</NavLink>
          {user?.globalRole === 'ADMIN' && <NavLink to="/admin"><Icon name="shield" size={16} />{t('nav.admin')}</NavLink>}
        </nav>
        <div className="topbar-end">
          <LanguageSwitch />
          <NotificationBell />
          <Link to="/profile" className="me-link" title={t('nav.profile')}>
            <Avatar user={user} size={30} />
            <span className="me-name">{user?.name}</span>
          </Link>
          <button type="button" className="icon-btn" onClick={logout} title={t('nav.logout')} aria-label={t('nav.logout')}>
            <Icon name="logout" size={18} />
          </button>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
