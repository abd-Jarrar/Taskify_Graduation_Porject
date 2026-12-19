import { useState } from 'react';
import { get } from '../api/client.js';
import { useLoad } from '../api/hooks.js';
import AdminTabs from '../components/AdminTabs.jsx';
import { EmptyState, ErrorBox, Pagination, Spinner } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

const ACTIONS = ['USER_CREATED', 'ROLE_CHANGED', 'USER_DEACTIVATED', 'USER_ACTIVATED', 'PASSWORD_RESET', 'USER_DELETED', 'SETTINGS_UPDATED'];

/** Everything an admin did to accounts and system settings, newest first. Written by the Identity Service in the same transaction as the change. */
export default function AdminAuditPage() {
  const { t, formatDate } = useI18n();
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(() => get('/admin/audit-log', { action, page, pageSize: 20 }), [action, page]);

  const detail = (e) => {
    const d = e.details ?? {};
    if (e.action === 'ROLE_CHANGED') return `${d.from} → ${d.to}`;
    if (e.action === 'SETTINGS_UPDATED') return Object.entries(d).map(([k, v]) => `${k}: ${v.from} → ${v.to}`).join(', ');
    return Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(', ');
  };

  return (
    <div>
      <div className="page-head"><h1>{t('admin.audit')}</h1></div>
      <AdminTabs />
      <div className="toolbar">
        <select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label={t('admin.auditAction')}>
          <option value="">{t('admin.allActions')}</option>
          {ACTIONS.map((a) => <option key={a} value={a}>{t(`audit.${a}`)}</option>)}
        </select>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data && data.data.length === 0 && <EmptyState icon="inbox" title={t('admin.auditEmpty')} />}
      {data && data.data.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('admin.auditWhen')}</th><th>{t('admin.auditActor')}</th><th>{t('admin.auditAction')}</th><th>{t('admin.auditTarget')}</th><th>{t('admin.auditDetails')}</th></tr></thead>
            <tbody>
              {data.data.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{formatDate(e.createdAt)}</td>
                  <td dir="ltr">{e.actor.email}</td>
                  <td>{t(`audit.${e.action}`)}</td>
                  <td dir="ltr">{e.target?.email ?? '–'}</td>
                  <td dir="ltr" className="muted small">{detail(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination pagination={data?.pagination} onPage={setPage} />
    </div>
  );
}
