import { useState } from 'react';
import { del, get, patch, post } from '../api/client.js';
import { useDebounced, useLoad } from '../api/hooks.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AdminTabs from '../components/AdminTabs.jsx';
import Icon from '../components/Icon.jsx';
import { ConfirmDialog, ErrorBox, Field, Modal, Pagination, RoleBadge, Spinner, UserChip } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

function ResetPasswordModal({ target, onClose }) {
  const { t } = useI18n();
  const [pw, setPw] = useState('');
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await post(`/admin/users/${target.id}/reset-password`, { newPassword: pw });
      setDone(true);
    } catch (err) {
      setError(err);
    }
  };
  return (
    <Modal title={t('admin.resetPassword')} onClose={onClose}>
      <form onSubmit={submit}>
        <p>{target.name} — <span dir="ltr">{target.email}</span></p>
        <ErrorBox error={error} />
        {done ? <div className="alert alert-ok">{t('admin.passwordReset')}</div> : (
          <Field label={t('profile.newPassword')} hint={t('auth.passwordHint')}>
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" dir="ltr" autoFocus />
          </Field>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.close')}</button>
          {!done && <button className="btn btn-primary">{t('common.save')}</button>}
        </div>
      </form>
    </Modal>
  );
}

function CreateUserModal({ onClose, onCreated }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'MEMBER' });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await post('/admin/users', { ...form, name: form.name.trim(), email: form.email.trim() });
      onCreated();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <Modal title={t('admin.createUser')} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label={t('auth.name')}><input value={form.name} onChange={set('name')} required minLength={2} maxLength={100} autoFocus /></Field>
        <Field label={t('auth.email')}><input type="email" value={form.email} onChange={set('email')} required dir="ltr" /></Field>
        <Field label={t('auth.password')} hint={t('auth.passwordHint')}><input type="password" value={form.password} onChange={set('password')} required minLength={8} maxLength={72} dir="ltr" /></Field>
        <Field label={t('admin.role')}>
          <select value={form.role} onChange={set('role')}>
            <option value="MEMBER">{t('role.MEMBER')}</option>
            <option value="ADMIN">{t('role.ADMIN')}</option>
          </select>
        </Field>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary">{t('common.create')}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminUsersPage() {
  const { t } = useI18n();
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [reset, setReset] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState(null);
  const q = useDebounced(search);
  const { data, error, loading, reload } = useLoad(
    () => get('/admin/users', { search: q, role, status, page, pageSize: 20 }),
    [q, role, status, page],
  );

  const act = async (fn) => {
    setActionError(null);
    try {
      await fn();
      reload();
    } catch (err) {
      setActionError(err);
    }
  };

  return (
    <div>
      <div className="page-head">
        <h1>{t('admin.users')}</h1>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>{t('admin.createUser')}</button>
      </div>
      <AdminTabs />
      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" size={16} />
          <input type="search" placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
          <option value="">{t('admin.allRoles')}</option>
          <option value="ADMIN">{t('role.ADMIN')}</option>
          <option value="MEMBER">{t('role.MEMBER')}</option>
        </select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('admin.allStatuses')}</option>
          <option value="active">{t('admin.active')}</option>
          <option value="inactive">{t('admin.inactive')}</option>
        </select>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      <ErrorBox error={actionError} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{t('auth.name')}</th><th>{t('auth.email')}</th><th>{t('admin.role')}</th><th>{t('admin.status')}</th><th /></tr>
            </thead>
            <tbody>
              {data.data.map((u) => {
                const self = u.id === me.id;
                return (
                  <tr key={u.id}>
                    <td><UserChip user={u} /></td>
                    <td dir="ltr" className="muted">{u.email}</td>
                    <td><RoleBadge role={u.globalRole} /></td>
                    <td>{u.isActive ? t('admin.active') : <span className="muted">{t('admin.inactive')}</span>}</td>
                    <td className="row-actions">
                      {!self && (
                        <>
                          <button type="button" className="btn btn-small" onClick={() => act(() => patch(`/admin/users/${u.id}/role`, { role: u.globalRole === 'ADMIN' ? 'MEMBER' : 'ADMIN' }))}>
                            {u.globalRole === 'ADMIN' ? t('admin.makeMember') : t('admin.makeAdmin')}
                          </button>
                          <button type="button" className="btn btn-small" onClick={() => act(() => patch(`/admin/users/${u.id}/status`, { isActive: !u.isActive }))}>
                            {u.isActive ? t('admin.deactivate') : t('admin.activate')}
                          </button>
                          <button type="button" className="btn btn-small" onClick={() => setReset(u)}>{t('admin.resetPassword')}</button>
                          <button type="button" className="btn btn-small btn-danger" onClick={() => setConfirmDelete(u)}>{t('common.delete')}</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination pagination={data?.pagination} onPage={setPage} />
      {reset && <ResetPasswordModal target={reset} onClose={() => setReset(null)} />}
      {creating && <CreateUserModal onClose={() => setCreating(false)} onCreated={() => { setCreating(false); reload(); }} />}
      {confirmDelete && (
        <ConfirmDialog
          danger
          title={t('admin.deleteUser')}
          message={t('admin.deleteUserConfirm', { name: confirmDelete.name })}
          confirmLabel={t('common.delete')}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { const u = confirmDelete; setConfirmDelete(null); act(() => del(`/admin/users/${u.id}`)); }}
        />
      )}
    </div>
  );
}
