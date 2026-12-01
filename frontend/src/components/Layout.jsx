import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import NotificationBell from './NotificationBell.jsx';
import { Avatar } from './ui.jsx';

export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <button type="button" className="btn btn-small" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} title={t('nav.language')}>
      {lang === 'ar' ? 'English' : 'العربية'}
    </button>
  );
}

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">Mini Jira</Link>
        <nav className="topnav">
          <NavLink to="/" end>{t('nav.projects')}</NavLink>
          {user?.globalRole === 'ADMIN' && <NavLink to="/admin/users">{t('nav.admin')}</NavLink>}
        </nav>
        <div className="topbar-end">
          <LanguageSwitch />
          <NotificationBell />
          <Link to="/profile" className="me-link" title={t('nav.profile')}>
            <Avatar user={user} size={26} />
            <span className="me-name">{user?.name}</span>
          </Link>
          <button type="button" className="btn btn-small" onClick={logout}>{t('nav.logout')}</button>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
