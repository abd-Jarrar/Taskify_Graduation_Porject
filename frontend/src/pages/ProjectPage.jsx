import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { get, getAll } from '../api/client.js';
import { useLoad } from '../api/hooks.js';
import { useAuth } from '../auth/AuthContext.jsx';
import ActivityTab from '../components/project/ActivityTab.jsx';
import DashboardTab from '../components/project/DashboardTab.jsx';
import BacklogTab from '../components/project/BacklogTab.jsx';
import BoardTab from '../components/project/BoardTab.jsx';
import CalendarTab from '../components/project/CalendarTab.jsx';
import Icon from '../components/Icon.jsx';
import IssueModal from '../components/project/IssueModal.jsx';
import IssuesTab from '../components/project/IssuesTab.jsx';
import MembersTab from '../components/project/MembersTab.jsx';
import ReportsTab from '../components/project/ReportsTab.jsx';
import SettingsTab from '../components/project/SettingsTab.jsx';
import { colorFor, ErrorBox, RoleBadge, Spinner } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

export default function ProjectPage() {
  const { projectId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { user } = useAuth();
  const [refreshKey, setRefreshKey] = useState(0);

  const tab = ['dashboard', 'board', 'backlog', 'issues', 'calendar', 'reports', 'activity', 'members', 'settings'].includes(params.get('tab')) ? params.get('tab') : 'board';
  const issueKey = params.get('issue');

  const project = useLoad(() => get(`/projects/${projectId}`), [projectId]);
  const members = useLoad(() => getAll(`/projects/${projectId}/members`), [projectId]);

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
  const memberList = members.data ?? [];
  const tabs = [['dashboard', 'chart', t('tabs.dashboard')], ['board', 'board', t('tabs.board')], ['backlog', 'inbox', t('tabs.backlog')], ['issues', 'list', t('tabs.issues')], ['calendar', 'calendar', t('tabs.calendar')], ['reports', 'report', t('tabs.reports')], ['activity', 'clock', t('tabs.activity')], ['members', 'users', t('tabs.members')], ['settings', 'settings', t('tabs.settings')]];
  const [tileBg, tileFg] = colorFor(p.key);

  return (
    <div>
      <nav className="breadcrumb" aria-label="breadcrumb">
        <Link to="/">{t('nav.projects')}</Link><span>/</span><span dir="ltr">{p.key}</span>
      </nav>
      <div className="page-head">
        <div className="project-title">
          <span className="project-tile project-tile-lg" style={{ background: tileBg, color: tileFg }} dir="ltr">{p.key.slice(0, 3)}</span>
          <div>
            <h1>{p.name}</h1>
            {p.description && <p className="muted">{p.description}</p>}
          </div>
        </div>
        <div>{p.myRole ? <RoleBadge role={p.myRole} /> : <span className="badge badge-gray">{t('projects.viewingAsAdmin')}</span>}</div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([id, icon, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`tab ${tab === id ? 'on' : ''}`} onClick={() => update({ tab: id === 'board' ? null : id })}><Icon name={icon} size={16} />{label}</button>
        ))}
      </div>

      {tab === 'dashboard' && <DashboardTab project={p} refreshKey={refreshKey} onViewAll={() => update({ tab: 'activity' })} />}
      {tab === 'activity' && <ActivityTab project={p} refreshKey={refreshKey} />}
      {tab === 'board' && (
        <BoardTab project={p} members={memberList} canCreate={canCreate} canAssign={isManager} canManage={isManager} refreshKey={refreshKey}
          onOpen={(key) => update({ issue: key })} onChanged={bump} onGoBacklog={() => update({ tab: 'backlog' })} />
      )}
      {tab === 'backlog' && (
        <BacklogTab project={p} members={memberList} canCreate={canCreate} canAssign={isManager} canManage={isManager} refreshKey={refreshKey}
          onOpen={(key) => update({ issue: key })} onChanged={bump} />
      )}
      {tab === 'issues' && (
        <IssuesTab project={p} members={memberList} canCreate={canCreate} canAssign={isManager} refreshKey={refreshKey}
          onOpen={(key) => update({ issue: key })} onChanged={bump} />
      )}
      {tab === 'calendar' && <CalendarTab project={p} members={memberList} refreshKey={refreshKey} onOpen={(key) => update({ issue: key })} />}
      {tab === 'reports' && <ReportsTab project={p} canAssign={isManager} refreshKey={refreshKey} onOpen={(key) => update({ issue: key })} onChanged={bump} />}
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
