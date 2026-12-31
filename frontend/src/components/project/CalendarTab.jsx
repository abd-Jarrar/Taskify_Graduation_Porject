import { useState } from 'react';
import { get } from '../../api/client.js';
import { useI18n } from '../../i18n/index.jsx';
import Calendar from '../Calendar.jsx';

/** The project's issues and subtasks on their due dates. */
export default function CalendarTab({ project, members, refreshKey, onOpen }) {
  const { t } = useI18n();
  const [assignee, setAssignee] = useState('');
  const [priority, setPriority] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  return (
    <div>
      <div className="toolbar">
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label={t('issue.assignee')}>
          <option value="">{t('issues.anyAssignee')}</option>
          <option value="me">{t('issues.assignedToMe')}</option>
          <option value="unassigned">{t('issue.unassigned')}</option>
          {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name || m.userId}</option>)}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label={t('issue.priority')}>
          <option value="">{t('calendar.anyPriority')}</option>
          {['HIGH', 'MEDIUM', 'LOW'].map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> {t('calendar.openOnly')}</label>
      </div>
      <Calendar
        fetchRange={(from, to) => get(`/projects/${project.id}/issues/calendar`, { from, to, assignee, priority, openOnly: openOnly ? 'true' : undefined })}
        deps={[project.id, assignee, priority, openOnly, refreshKey]}
        onOpen={(issue) => onOpen(issue.key)}
        extra={(i) => i.assignee?.name ?? t('issue.unassigned')}
      />
    </div>
  );
}
