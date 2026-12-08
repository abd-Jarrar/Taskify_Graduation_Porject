import { useI18n } from '../../i18n/index.jsx';
import { activityText } from '../../lib/activityText.js';
import { Avatar } from '../ui.jsx';
import { useDay } from './SprintParts.jsx';

/** A list of activity entries, newest first: who, what happened, when. */
export default function ActivityList({ items, emptyText }) {
  const { t, formatDate } = useI18n();
  const day = useDay();
  if (!items.length) return <p className="muted small">{emptyText ?? t('activity.empty')}</p>;
  return (
    <ul className="activity-list">
      {items.map((e) => (
        <li key={e.id} className="activity-item">
          {e.actor ? <Avatar user={e.actor} size={26} /> : <span className="avatar-empty" />}
          <div>
            <div className="activity-text" dir="auto">{activityText(e, t, day)}</div>
            <div className="muted small">{formatDate(e.createdAt)}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
