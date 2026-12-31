import { useEffect, useState } from 'react';
import { get } from '../../api/client.js';
import { useI18n } from '../../i18n/index.jsx';

/** Under the assignee field: the least loaded person of the team, one click to choose them. Shows nothing if it cannot load. */
export default function AssigneeHint({ projectId, value, onPick }) {
  const { t } = useI18n();
  const [best, setBest] = useState(null);
  useEffect(() => {
    let on = true;
    get(`/projects/${projectId}/workload`)
      .then((w) => on && w.suggestedAssignee && setBest({ user: w.suggestedAssignee, load: w.people.find((p) => p.user.id === w.suggestedAssignee.id) }))
      .catch(() => {});
    return () => { on = false; };
  }, [projectId]);
  if (!best?.user.name || best.user.id === value) return null;
  return (
    <span className="field-hint">
      <button type="button" className="link-btn" onClick={() => onPick(best.user.id)}>{t('workload.hint', { name: best.user.name, n: best.load?.open ?? 0 })}</button>
    </span>
  );
}
