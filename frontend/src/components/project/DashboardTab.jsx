import { get } from '../../api/client.js';
import { useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import { BarRows, Burndown } from '../charts.jsx';
import { ErrorBox, Spinner } from '../ui.jsx';
import ActivityList from './ActivityList.jsx';
import { SprintDates, useDay } from './SprintParts.jsx';

const STATUS_COLOR = { TODO: 'var(--chart-neutral)', IN_PROGRESS: 'var(--chart-1)', DONE: 'var(--chart-done)' };

/** Project dashboard: counts, active sprint progress and burndown, recent activity. */
export default function DashboardTab({ project, refreshKey, onViewAll }) {
  const { t } = useI18n();
  const day = useDay();
  const { data, error, loading, reload } = useLoad(() => get(`/projects/${project.id}/dashboard`), [project.id, refreshKey]);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !data) return <Spinner />;
  if (!data) return null;
  const s = data.sprint;
  const pct = s && s.issueCount ? Math.round((s.doneCount / s.issueCount) * 100) : 0;

  return (
    <div className="dashboard">
      <div className="stat-tiles">
        <div className="stat"><span className="stat-n">{data.total}</span><span className="muted">{t('dashboard.total')}</span></div>
        <div className="stat"><span className="stat-n">{data.backlogCount}</span><span className="muted">{t('dashboard.backlog')}</span></div>
        <div className="stat">
          <span className="stat-n">{s ? `${pct}%` : '–'}</span>
          <span className="muted">{s ? s.name : t('dashboard.noSprint')}</span>
        </div>
      </div>

      <div className="dash-grid">
        <section className="panel">
          <h3>{t('dashboard.byStatus')}</h3>
          <BarRows rows={['TODO', 'IN_PROGRESS', 'DONE'].map((k) => ({ key: k, label: t(`status.${k}`), value: data.byStatus[k], color: STATUS_COLOR[k] }))} />
        </section>
        <section className="panel">
          <h3>{t('dashboard.byPriority')}</h3>
          <BarRows rows={['HIGH', 'MEDIUM', 'LOW'].map((k) => ({ key: k, label: t(`priority.${k}`), value: data.byPriority[k] }))} />
        </section>
        <section className="panel">
          <h3>{t('dashboard.byAssignee')}</h3>
          {data.byAssignee.length === 0 ? <p className="muted small">{t('dashboard.empty')}</p> : (
            <BarRows rows={data.byAssignee.map((a, i) => ({
              key: a.user?.id ?? `none-${i}`,
              label: a.user ? (a.user.name || a.user.id) : t('issue.unassigned'),
              value: a.total,
              display: `${a.done}/${a.total}`,
            }))} />
          )}
          <p className="muted small">{t('dashboard.subtasksNote')}</p>
        </section>
        <section className="panel">
          <h3>{t('dashboard.sprintProgress')}</h3>
          {!s ? <p className="muted small">{t('dashboard.noSprint')}</p> : (
            <>
              <p><strong>{s.name}</strong> <SprintDates sprint={s} /></p>
              <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${pct}%` }} /></div>
              <p className="muted small">{t('dashboard.doneOf', { done: s.doneCount, total: s.issueCount })}</p>
            </>
          )}
        </section>
      </div>

      {data.burndown && (
        <section className="panel">
          <h3>{t('dashboard.burndown')} · {s.name}</h3>
          <p className="muted small">{t('dashboard.burndownHint')}</p>
          <Burndown days={data.burndown.days} formatDay={day} />
        </section>
      )}

      <section className="panel">
        <h3>{t('dashboard.recent')}</h3>
        <ActivityList items={data.recent} />
        {data.recent.length > 0 && <button type="button" className="link-btn" onClick={onViewAll}>{t('dashboard.viewAll')}</button>}
      </section>
    </div>
  );
}
