import { useState } from 'react';
import { del, get, patch, post } from '../../api/client.js';
import { useLoad } from '../../api/hooks.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { Avatar, ConfirmDialog, ErrorBox, RoleBadge, Spinner } from '../ui.jsx';

const ROLES = ['MANAGER', 'DEVELOPER', 'VIEWER'];

/** "Direct Add": exact email -> preview (name, avatar, email) -> pick a role -> Add. */
function AddMember({ projectId, onAdded }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [preview, setPreview] = useState(null);
  const [role, setRole] = useState('DEVELOPER');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const lookup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      setPreview(await get(`/projects/${projectId}/members/lookup`, { email: email.trim() }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await post(`/projects/${projectId}/members`, { email: preview.user.email, role });
      setEmail('');
      setPreview(null);
      onAdded();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h3>{t('members.add')}</h3>
      <form className="inline-form" onSubmit={lookup}>
        <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setPreview(null); }} placeholder={t('members.emailPlaceholder')} required dir="ltr" />
        <button className="btn" disabled={busy}>{t('members.find')}</button>
      </form>
      <p className="muted small">{t('members.exactEmail')}</p>
      <ErrorBox error={error} />
      {preview && (
        <div className="preview">
          <Avatar user={preview.user} size={40} />
          <div className="grow">
            <strong>{preview.user.name}</strong>
            <div className="muted small" dir="ltr">{preview.user.email}</div>
            {preview.alreadyMember && <div className="alert alert-error">{t('members.alreadyMember')}</div>}
            {!preview.isActive && <div className="alert alert-error">{t('members.deactivated')}</div>}
          </div>
          {preview.canBeAdded && (
            <>
              <select value={role} onChange={(e) => setRole(e.target.value)} aria-label={t('members.role')}>
                {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
              </select>
              <button type="button" className="btn btn-primary" onClick={add} disabled={busy}>{t('members.addButton')}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const SHOWN_ISSUES = 5;

/** Asks before a member is removed (or leaves), naming the open issues that will lose their assignee. */
function RemoveMemberDialog({ project, member, leaving, busy, onCancel, onConfirm }) {
  const { t } = useI18n();
  // Subtasks count too: the Issue Service unassigns every open issue of the person.
  const { data, error, loading } = useLoad(
    () => get(`/projects/${project.id}/issues`, { assignee: member.userId, statusCategory: ['TODO', 'IN_PROGRESS'], includeSubtasks: 'true', sort: 'priority', pageSize: SHOWN_ISSUES }),
    [project.id, member.userId],
  );
  const total = data?.pagination.total ?? 0;
  const label = leaving ? t('members.leave') : t('members.remove');

  return (
    <ConfirmDialog
      danger
      title={label}
      message={leaving ? t('members.leaveConfirm', { project: project.name }) : t('members.removeConfirm', { name: member.user.name || '' })}
      confirmLabel={label}
      busy={busy || loading}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {loading && <Spinner />}
      {/* The count is only a warning, so failing to read it must not block the removal. */}
      {error && <p className="muted">{t('members.openUnknown')}</p>}
      {data && total === 0 && <p className="muted">{t('members.noOpenIssues')}</p>}
      {data && total > 0 && (
        <div className="alert alert-error" role="status">
          <div>{t('members.openIssues', { n: total })}</div>
          <ul>
            {data.data.map((i) => <li key={i.id}><bdi>{i.key}</bdi> · <bdi>{i.title}</bdi></li>)}
            {total > data.data.length && <li>{t('members.moreIssues', { n: total - data.data.length })}</li>}
          </ul>
        </div>
      )}
    </ConfirmDialog>
  );
}

export default function MembersTab({ project, members, canManage, onChanged, onLeft }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(null); // { member, leaving }
  const [busy, setBusy] = useState(false);

  const changeRole = async (m, role) => {
    setError(null);
    try {
      await patch(`/projects/${project.id}/members/${m.userId}`, { role });
      onChanged();
    } catch (err) {
      setError(err);
      onChanged(); // re-read so the select shows the real role again
    }
  };

  const remove = async () => {
    const { member, leaving } = confirm;
    setBusy(true);
    setError(null);
    try {
      await del(`/projects/${project.id}/members/${member.userId}`);
      setConfirm(null);
      if (leaving) onLeft();
      else onChanged();
    } catch (err) {
      setConfirm(null);
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <ErrorBox error={error} />
      {canManage && <AddMember projectId={project.id} onAdded={onChanged} />}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t('auth.name')}</th><th>{t('auth.email')}</th><th>{t('members.role')}</th><th /></tr></thead>
          <tbody>
            {members.map((m) => {
              const self = m.userId === user.id;
              return (
                <tr key={m.userId}>
                  <td><span className="user-chip"><Avatar user={m.user} size={26} /><span>{m.user.name || m.userId}{self ? ` (${t('members.you')})` : ''}</span></span></td>
                  <td className="muted" dir="ltr">{m.user.email}</td>
                  <td>
                    {canManage ? (
                      <select value={m.role} onChange={(e) => changeRole(m, e.target.value)} aria-label={t('members.role')}>
                        {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
                      </select>
                    ) : <RoleBadge role={m.role} />}
                  </td>
                  <td className="row-actions">
                    {canManage && !self && <button type="button" className="btn btn-small btn-danger" onClick={() => setConfirm({ member: m, leaving: false })}>{t('members.remove')}</button>}
                    {self && <button type="button" className="btn btn-small" onClick={() => setConfirm({ member: m, leaving: true })}>{t('members.leave')}</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {confirm && (
        <RemoveMemberDialog
          project={project}
          member={confirm.member}
          leaving={confirm.leaving}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={remove}
        />
      )}
    </div>
  );
}
