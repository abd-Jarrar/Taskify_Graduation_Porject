import { get } from '../api/client.js';
import { useLoad } from '../api/hooks.js';
import AdminTabs from '../components/AdminTabs.jsx';
import { BarRows, Columns } from '../components/charts.jsx';
import { useDay } from '../components/project/SprintParts.jsx';
import { ErrorBox, Spinner } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

const STATUS_COLOR = { TODO: 'var(--chart-neutral)', IN_PROGRESS: 'var(--chart-1)', DONE: 'var(--chart-done)' };

/**
 * System dashboard. The numbers come from three services (users, projects, issues); each box loads on its own,
 * so one service being down only blanks its own box.
 */
export default function AdminDashboardPage() {
  const { t } = useI18n();
  const day = useDay();
  const users = useLoad(() => get('/admin/stats'), []);
  const projects = useLoad(() => get('/admin/stats/projects'), []);
  const issues = useLoad(() => get('/admin/stats/issues'), []);

  return (
    <div>
      <div className="page-head"><h1>{t('admin.title')}</h1></div>
      <AdminTabs />
      <div className="dashboard">
        <Box state={users}>
          {(u) => (
            <>
              <div className="stat-tiles">
                <Stat n={u.total} label={t('admin.stat.users')} />
                <Stat n={u.active} label={t('admin.stat.active')} />
                <Stat n={u.inactive} label={t('admin.stat.inactive')} />
                <Stat n={u.admins} label={t('admin.stat.admins')} />
                <Stat n={u.newLast7Days} label={t('admin.stat.new7')} />
              </div>
              <section className="panel">
                <h3>{t('admin.registrations')}</h3>
                <Columns days={u.registrationsPerDay} formatDay={day} label={t('admin.registrations')} />
              </section>
            </>
          )}
        </Box>

        <Box state={projects}>
          {(p) => (
            <>
              <div className="stat-tiles">
                <Stat n={p.projects} label={t('admin.stat.projects')} />
                <Stat n={p.newLast30Days} label={t('admin.stat.newProjects')} />
                <Stat n={p.memberships} label={t('admin.stat.memberships')} />
                <Stat n={p.averageMembers} label={t('admin.stat.avgMembers')} />
              </div>
              <section className="panel">
                <h3>{t('admin.largest')}</h3>
                {p.largest.length === 0 ? <p className="muted small">{t('dashboard.empty')}</p> : (
                  <BarRows rows={p.largest.map((x) => ({ key: x.id, label: `${x.key} · ${x.name}`, value: x.members }))} />
                )}
              </section>
            </>
          )}
        </Box>

        <Box state={issues}>
          {(i) => (
            <>
              <div className="stat-tiles">
                <Stat n={i.issues} label={t('admin.stat.issues')} />
                <Stat n={i.sprints.ACTIVE} label={t('admin.stat.activeSprints')} />
                <Stat n={i.comments} label={t('admin.stat.comments')} />
                <Stat n={i.activityLast7Days} label={t('admin.stat.activity7')} />
              </div>
              <div className="dash-grid">
                <section className="panel">
                  {/* Projects have their own statuses; across projects only the category compares. */}
                  <h3>{t('admin.byCategory')}</h3>
                  <BarRows rows={['TODO', 'IN_PROGRESS', 'DONE'].map((k) => ({ key: k, label: t(`workflow.category.${k}`), value: i.byCategory[k], color: STATUS_COLOR[k] }))} />
                </section>
                <section className="panel">
                  <h3>{t('admin.issuesCreated')}</h3>
                  <Columns days={i.createdPerDay} formatDay={day} label={t('admin.issuesCreated')} />
                </section>
              </div>
            </>
          )}
        </Box>
      </div>
    </div>
  );
}

const Stat = ({ n, label }) => <div className="stat"><span className="stat-n">{n}</span><span className="muted">{label}</span></div>;

function Box({ state, children }) {
  if (state.error) return <ErrorBox error={state.error} onRetry={state.reload} />;
  if (state.loading && !state.data) return <Spinner />;
  return state.data ? children(state.data) : null;
}
