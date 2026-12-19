import { NavLink } from 'react-router-dom';
import { useI18n } from '../i18n/index.jsx';

/** Navigation inside the admin area. */
export default function AdminTabs() {
  const { t } = useI18n();
  return (
    <div className="tabs" role="tablist">
      <NavLink to="/admin" end className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>{t('admin.dashboard')}</NavLink>
      <NavLink to="/admin/users" className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>{t('admin.users')}</NavLink>
      <NavLink to="/admin/audit" className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>{t('admin.audit')}</NavLink>
      <NavLink to="/admin/settings" className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>{t('admin.settings')}</NavLink>
    </div>
  );
}
