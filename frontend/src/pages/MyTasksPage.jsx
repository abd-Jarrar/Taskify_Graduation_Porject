import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, getAll } from '../api/client.js';
import { useLoad } from '../api/hooks.js';
import Calendar, { ViewSwitch } from '../components/Calendar.jsx';
import Icon from '../components/Icon.jsx';
import { DueBadge, EmptyState, ErrorBox, PriorityBadge, ScoreBadge, Spinner, StatusBadge, TypeBadge } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';
import { toDayString } from '../lib/dates.js';
import { groupTasks, nameProjects } from '../lib/myTasks.js';

const GROUP_ICON = { overdue: 'clock', soon: 'bell', rest: 'list' };

/** The caller's open issues and subtasks in every project, most urgent first, as a list or on a calendar. */
export default function MyTasksPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [view, setView] = useState('list');
  const [projectId, setProjectId] = useState('');
  const { data, error, loading, reload } = useLoad(
    () => Promise.all([
      get('/issues/mine', { projectId }),
      // Project names for the labels; the tasks themselves carry only the project key.
      getAll('/projects', { scope: 'mine' }).catch(() => []),
    ]).then(([tasks, projects]) => ({ ...tasks, names: new Map(projects.map((p) => [p.id, p.name])) })),
    [projectId],
  );

  const today = toDayString();
  const projects = useMemo(() => (data ? nameProjects(data.projects, data.names) : []), [data]);
  const shown = useMemo(() => data?.data ?? [], [data]);
  const groups = useMemo(() => groupTasks(shown, today), [shown, today]);
  const projectName = (id) => projects.find((p) => p.id === id)?.name;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('myTasks.title')}</h1>
          <p className="muted">{t('myTasks.subtitle')}</p>
        </div>
        <div className="toolbar">
          {(projects.length > 1 || projectId) && (
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label={t('myTasks.project')}>
              <option value="">{t('myTasks.allProjects')}</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.count})</option>)}
            </select>
          )}
          <ViewSwitch view={view} onChange={setView} />
        </div>
      </div>

      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data?.incomplete && <p className="alert alert-error" role="status">{t('myTasks.incomplete')}</p>}
      {data && view === 'calendar' && (
        <Calendar
          fetchRange={(dueFrom, dueTo) => get('/issues/mine', { dueFrom, dueTo, projectId })}
          deps={[projectId]}
          onOpen={(x) => navigate(`/projects/${x.projectId}?issue=${encodeURIComponent(x.key)}`)}
          extra={(x) => projectName(x.projectId) ?? x.projectKey}
        />
      )}
      {data && view === 'list' && shown.length === 0 && (
        <EmptyState icon="check" title={t('myTasks.empty')}>{t('myTasks.emptyHint')}</EmptyState>
      )}

      {view === 'list' && groups.map((g) => (
        <section key={g.id} className={`task-group task-group-${g.id}`}>
          <h2><Icon name={GROUP_ICON[g.id]} size={16} />{t(`myTasks.group.${g.id}`)} <span className="count">{g.tasks.length}</span></h2>
          <div className="table-wrap">
            <table className="table issues-table">
              <thead>
                <tr><th>{t('issue.key')}</th><th>{t('issue.title')}</th><th>{t('myTasks.project')}</th><th>{t('issue.type')}</th><th>{t('issue.priority')}</th><th>{t('issue.status')}</th><th>{t('due.label')}</th><th title={t('score.help')}>{t('score.label')}</th></tr>
              </thead>
              <tbody>
                {g.tasks.map((x) => (
                  <tr key={x.id}>
                    <td dir="ltr" className="nowrap">
                      <Link to={`/projects/${x.projectId}?issue=${encodeURIComponent(x.key)}`}>{x.key}</Link>
                    </td>
                    <td>
                      {x.parentKey && <span className="muted small" title={x.parentTitle ?? undefined}><span dir="ltr">{x.parentKey}</span> › </span>}
                      <Link to={`/projects/${x.projectId}?issue=${encodeURIComponent(x.key)}`} className="plain-link">{x.title}</Link>
                      {x.subtasks?.total > 0 && <span className="muted small"> ({x.subtasks.done}/{x.subtasks.total})</span>}
                    </td>
                    <td className="nowrap">{projectName(x.projectId) ?? x.projectKey}</td>
                    <td><TypeBadge type={x.type} /></td>
                    <td><PriorityBadge priority={x.priority} /></td>
                    <td><StatusBadge status={x.status} workflow={{ statuses: [x.statusInfo] }} /></td>
                    <td className="nowrap"><DueBadge issue={x} compact /></td>
                    <td><ScoreBadge score={x.score} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {view === 'list' && data && data.total > data.data.length && (
        <p className="muted small">{t('myTasks.limited', { n: data.data.length, total: data.total })}</p>
      )}
    </div>
  );
}
