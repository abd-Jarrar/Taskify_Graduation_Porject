import { useState } from 'react';
import { get } from '../../api/client.js';
import { useLoad } from '../../api/hooks.js';
import { useI18n } from '../../i18n/index.jsx';
import { ErrorBox, Pagination, Spinner } from '../ui.jsx';
import ActivityList from './ActivityList.jsx';

/** The whole project's activity, newest first. */
export default function ActivityTab({ project, refreshKey }) {
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(
    () => get(`/projects/${project.id}/activity`, { page, pageSize: 20 }), [project.id, page, refreshKey],
  );
  return (
    <section className="panel">
      <h3>{t('activity.title')}</h3>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data && <ActivityList items={data.data} />}
      <Pagination pagination={data?.pagination} onPage={setPage} />
    </section>
  );
}
