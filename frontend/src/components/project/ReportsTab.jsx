import { useState } from 'react';
import { download, get, patch } from '../../api/client.js';
import { useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import { toDayString } from '../../lib/dates.js';
import { chartSeries, lastDays, MAX_DAILY_COLUMNS, rangeProblem } from '../../lib/report.js';
import { BarRows, Columns } from '../charts.jsx';
import Icon from '../Icon.jsx';
import { DueBadge, EmptyState, ErrorBox, PriorityBadge, ScoreBadge, Spinner, UserChip } from '../ui.jsx';
import { useDay } from './SprintParts.jsx';

/** Two parts: who has how much work now (with suggestions), and what was done in a range of days. */
export default function ReportsTab({ project, canAssign, refreshKey, onOpen, onChanged }) {
  return (
    <div className="dashboard">
      <Workload project={project} canAssign={canAssign} refreshKey={refreshKey} onOpen={onOpen} onChanged={onChanged} />
      <Report project={project} refreshKey={refreshKey} />
    </div>
  );
}

const LEVEL_BADGE = { OVERLOADED: 'red', NORMAL: 'blue', AVAILABLE: 'green' };
const LEVEL_COLOR = { OVERLOADED: '#dc2626', NORMAL: 'var(--chart-1)', AVAILABLE: 'var(--chart-done)' };

function Workload({ project, canAssign, refreshKey, onOpen, onChanged }) {
  const { t } = useI18n();
  const { data, error, loading, reload } = useLoad(() => get(`/projects/${project.id}/workload`), [project.id, refreshKey]);
  const [busy, setBusy] = useState(null);
  const [assignError, setAssignError] = useState(null);

  const accept = async (s) => {
    setBusy(s.issue.key);
    setAssignError(null);
    try {
      await patch(`/issues/${s.issue.key}`, { assigneeId: s.to.id });
      onChanged(); // reloads this part too
    } catch (err) {
      setAssignError(err);
    } finally {
      setBusy(null);
    }
  };

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && !data) return <Spinner />;
  if (!data) return null;
  const { limits } = data;
  return (
    <section className="panel">
      <h3>{t('workload.title')}</h3>
      <p className="muted small">{t('workload.explain', { ratio: limits.ratio, min: limits.minPoints, max: limits.maxPoints })}</p>
      {data.people.length > 0 && (
        <>
          <BarRows rows={data.people.map((p) => ({ key: p.user.id, label: p.user.name || p.user.id, value: p.points, color: LEVEL_COLOR[p.level] }))} />
          <p className="muted small">{t('workload.average', { n: data.average })}</p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t('workload.person')}</th><th>{t('workload.level')}</th><th>{t('workload.open')}</th><th>{t('workload.inProgress')}</th><th>{t('workload.high')}</th><th>{t('workload.overdue')}</th><th>{t('workload.dueSoon')}</th><th>{t('workload.points')}</th></tr></thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.user.id}>
                    <td><UserChip user={p.user} /></td>
                    <td><span className={`badge badge-${LEVEL_BADGE[p.level]}`}>{t(`workload.${p.level}`)}</span></td>
                    <td>{p.open}</td><td>{p.inProgress}</td><td>{p.byPriority.HIGH}</td>
                    <td className={p.overdue ? 'num-bad' : ''}>{p.overdue}</td><td>{p.dueSoon}</td><td><strong>{p.points}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {data.unassigned.open > 0 && <p className="small">{t('workload.unassigned', { n: data.unassigned.open })}</p>}

      <h3>{t('workload.suggestions')}</h3>
      <ErrorBox error={assignError} />
      {data.suggestions.length === 0 ? <p className="muted small">{t('workload.noSuggestions')}</p> : (
        <ul className="suggest-list">
          {data.suggestions.map((s) => (
            <li key={`${s.kind}-${s.issue.key}`}>
              <div className="grow">
                <button type="button" className="link-btn" onClick={() => onOpen(s.issue.key)}><bdi>{s.issue.key}</bdi> <bdi>{s.issue.title}</bdi></button>
                <div className="muted small">
                  {s.kind === 'ASSIGN'
                    ? t('workload.assignTo', { to: s.to.name || s.to.id })
                    : t('workload.moveTo', { from: s.from.name || s.from.id, to: s.to.name || s.to.id })}
                </div>
              </div>
              <PriorityBadge priority={s.issue.priority} />
              <DueBadge issue={s.issue} compact />
              <ScoreBadge score={s.issue.score} />
              {canAssign && <button type="button" className="btn btn-small" disabled={busy !== null} onClick={() => accept(s)}>{t('workload.accept')}</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Report({ project, refreshKey }) {
  const { t, lang } = useI18n();
  const day = useDay();
  const [range, setRange] = useState(() => lastDays(toDayString(), 30));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const problem = rangeProblem(range);
  const { data, error, loading, reload } = useLoad(
    () => (problem ? Promise.resolve(null) : get(`/projects/${project.id}/reports`, range)),
    [project.id, range.from, range.to, refreshKey],
  );

  const save = async (content) => {
    setSaving(true);
    setSaveError(null);
    try {
      await download(`/projects/${project.id}/reports/csv`, { ...range, content, lang }, `${project.key}-${content}-${range.from}-${range.to}.csv`);
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  const s = data?.summary;
  const weekly = data && data.perDay.length > MAX_DAILY_COLUMNS;
  const value = (v, suffix = '') => (v === null ? '–' : `${v}${suffix}`);
  return (
    <section className="panel report">
      <h3>{t('reports.title')}</h3>
      <div className="toolbar">
        <label className="inline-field">{t('reports.from')} <input type="date" value={range.from} max={range.to || undefined} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></label>
        <label className="inline-field">{t('reports.to')} <input type="date" value={range.to} min={range.from || undefined} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></label>
        {[7, 30, 90].map((n) => {
          const preset = lastDays(toDayString(), n);
          return <button key={n} type="button" className={`chip ${range.from === preset.from && range.to === preset.to ? 'on' : ''}`} onClick={() => setRange(preset)}>{t('reports.last', { n })}</button>;
        })}
        <button type="button" className="btn btn-small btn-push" disabled={saving || Boolean(problem)} onClick={() => save('issues')}><Icon name="download" size={15} />{t('reports.csvIssues')}</button>
        <button type="button" className="btn btn-small" disabled={saving || Boolean(problem)} onClick={() => save('people')}><Icon name="download" size={15} />{t('reports.csvPeople')}</button>
      </div>
      {problem && <p className="alert alert-error" role="alert">{t(problem)}</p>}
      <ErrorBox error={saveError} />
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data && !problem && (
        <>
          <div className="stat-tiles">
            {[
              ['created', s.created], ['completed', s.completed], ['onTimeRate', value(s.onTimeRate, '%')],
              ['averageDays', value(s.averageDays)], ['openNow', s.open], ['overdueNow', s.overdue],
            ].map(([key, v]) => <div key={key} className="stat"><span className="stat-n">{v}</span><span className="muted">{t(`reports.${key}`)}</span></div>)}
          </div>
          <div className="dash-grid report-charts">
            {['created', 'completed'].map((key) => (
              <div key={key}>
                <h4>{t(`reports.${key}`)} <span className="muted small">{t(weekly ? 'reports.perWeek' : 'reports.perDay')}</span></h4>
                <Columns days={chartSeries(data.perDay, key)} formatDay={day} label={t(`reports.${key}`)} />
              </div>
            ))}
          </div>
          <h4>{t('reports.byPerson')}</h4>
          {data.people.length === 0 ? <EmptyState icon="users" title={t('reports.empty')} /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{t('workload.person')}</th><th>{t('reports.completed')}</th><th>{t('reports.onTime')}</th><th>{t('reports.late')}</th><th>{t('reports.averageDays')}</th><th>{t('reports.openNow')}</th><th>{t('reports.overdueNow')}</th></tr></thead>
                <tbody>
                  {data.people.map((p) => (
                    <tr key={p.user?.id ?? 'none'}>
                      <td><UserChip user={p.user} /></td><td><strong>{p.completed}</strong></td><td>{p.onTime}</td>
                      <td className={p.late ? 'num-bad' : ''}>{p.late}</td><td>{value(p.averageDays)}</td><td>{p.open}</td><td className={p.overdue ? 'num-bad' : ''}>{p.overdue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted small">{t('reports.note')}</p>
        </>
      )}
    </section>
  );
}
