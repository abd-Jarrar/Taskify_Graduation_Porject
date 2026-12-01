import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { get } from '../api/client.js';
import { useLoad } from '../api/hooks.js';
import { useAuth } from '../auth/AuthContext.jsx';
import IssueModal from '../components/project/IssueModal.jsx';
import IssuesTab from '../components/project/IssuesTab.jsx';
import MembersTab from '../components/project/MembersTab.jsx';
import SettingsTab from '../components/project/SettingsTab.jsx';
import { ErrorBox, RoleBadge, Spinner } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

export default function ProjectPage() {
  const { projectId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { user } = useAuth();
  const [refreshKey, setRefreshKey] = useState(0);

  const tab = ['issues', 'members', 'settings'].includes(params.get('tab')) ? params.get('tab') : 'issues';
  const issueKey = params.get('issue');

  const project = useLoad(() => get(`/projects/${projectId}`), [projectId]);
  const members = useLoad(() => get(`/projects/${projectId}/members`, { pageSize: 100 }), [projectId]);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    setParams(next);
  };
  const bump = () => setRefreshKey((k) => k + 1);

  if (project.loading && !project.data) return <Spinner />;
  if (project.error) return <ErrorBox error={project.error} onRetry={project.reload} />;
  const p = project.data;
  const isAdmin = user.globalRole === 'ADMIN';
  const isManager = p.myRole === 'MANAGER';
  const canManageMembers = isManager || isAdmin;
  const canCreate = isManager || p.myRole === 'DEVELOPER';
  const memberList = members.data?.data ?? [];
  const tabs = [['issues', t('tabs.issues')], ['members', t('tabs.members')], ['settings', t('tabs.settings')]];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1><span className="key-tag" dir="ltr">{p.key}</span> {p.name}</h1>
          {p.description && <p className="muted">{p.description}</p>}
        </div>
        <div>{p.myRole ? <RoleBadge role={p.myRole} /> : <span className="badge badge-gray">{t('projects.viewingAsAdmin')}</span>}</div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`tab ${tab === id ? 'on' : ''}`} onClick={() => update({ tab: id === 'issues' ? null : id })}>{label}</button>
        ))}
      </div>

      {tab === 'issues' && (
        <IssuesTab project={p} members={memberList} canCreate={canCreate} canAssign={isManager} refreshKey={refreshKey}
          onOpen={(key) => update({ issue: key })} onChanged={bump} />
      )}
      {tab === 'members' && (
        members.error ? <ErrorBox error={members.error} onRetry={members.reload} /> : (
          <MembersTab project={p} members={memberList} canManage={canManageMembers}
            onChanged={() => { members.reload(); project.reload(); }} onLeft={() => navigate('/')} />
        )
      )}
      {tab === 'settings' && (
        <SettingsTab key={p.updatedAt} project={p} canEdit={isManager} canDelete={canManageMembers}
          onSaved={project.reload} onDeleted={() => navigate('/')} />
      )}

      {issueKey && (
        <IssueModal issueKey={issueKey} project={p} members={memberList}
          onOpen={(key) => update({ issue: key })} onClose={() => update({ issue: null })} onChanged={bump} />
      )}
    </div>
  );
}
