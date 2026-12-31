import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, patch, post } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { formatDay } from '../lib/dates.js';
import Icon from './Icon.jsx';

const POLL_MS = 30000;

/** Notification text in the current language, built from the type and ids (the server text is English only). */
export function notificationText(n, t, lang) {
  const d = n.data || {};
  const date = d.dueDate ? formatDay(d.dueDate, lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB') : '';
  switch (n.type) {
    case 'MEMBER_ADDED':
      return t('notif.MEMBER_ADDED', { project: d.projectKey || '', role: d.role ? t(`role.${d.role}`) : '' });
    case 'ISSUE_ASSIGNED':
      return t('notif.ISSUE_ASSIGNED', { key: d.issueKey || '' });
    case 'ISSUE_STATUS_CHANGED':
      return t('notif.ISSUE_STATUS_CHANGED', {
        key: d.issueKey || '',
        // Custom statuses carry their name; older notifications only the key of a built-in status.
        from: d.fromName ?? (d.from ? t(`status.${d.from}`) : ''),
        to: d.toName ?? (d.to ? t(`status.${d.to}`) : ''),
      });
    case 'COMMENT_ADDED':
      return t('notif.COMMENT_ADDED', { key: d.issueKey || '' });
    case 'COMMENT_MENTION':
      return t('notif.COMMENT_MENTION', { key: d.issueKey || '' });
    case 'ISSUE_DUE_TOMORROW':
    case 'ISSUE_OVERDUE':
      return t(`notif.${n.type}`, { key: d.issueKey || '', date });
    default:
      return n.message;
  }
}

export default function NotificationBell() {
  const { t, lang, formatDate } = useI18n();
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const box = useRef(null);

  const refreshCount = useCallback(() => {
    get('/notifications/unread-count').then((r) => setCount(r.unreadCount)).catch(() => {});
  }, []);

  useEffect(() => {
    refreshCount();
    const id = setInterval(refreshCount, POLL_MS);
    window.addEventListener('focus', refreshCount);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', refreshCount);
    };
  }, [refreshCount]);

  const loadList = useCallback(() => {
    setFailed(false);
    get('/notifications', { pageSize: 15 })
      .then((r) => {
        setItems(r.data);
        setCount(r.unreadCount);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    if (open) loadList();
  }, [open, loadList]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const openItem = async (n) => {
    setOpen(false);
    if (!n.isRead) {
      patch(`/notifications/${n.id}/read`).then((r) => setCount(r.unreadCount)).catch(() => {});
    }
    const projectId = n.projectId || n.data?.projectId;
    if (projectId) navigate(`/projects/${projectId}${n.data?.issueKey ? `?issue=${n.data.issueKey}` : ''}`);
  };

  const readAll = async () => {
    try {
      await post('/notifications/read-all');
      setCount(0);
      setItems((list) => list && list.map((n) => ({ ...n, isRead: true })));
    } catch {
      /* the next poll shows the real count */
    }
  };

  return (
    <div className="bell" ref={box}>
      <button type="button" className="icon-btn bell-btn" onClick={() => setOpen((o) => !o)} aria-label={t('notif.title')} aria-expanded={open}>
        <Icon name="bell" size={20} />
        {count > 0 && <span className="bell-count">{count > 99 ? '99+' : count}</span>}
      </button>
      {open && (
        <div className="bell-panel">
          <div className="bell-head">
            <strong>{t('notif.title')}</strong>
            <button type="button" className="link-btn" onClick={readAll} disabled={count === 0}>{t('notif.readAll')}</button>
          </div>
          {failed && <div className="muted pad">{t('notif.loadFailed')}</div>}
          {!failed && items === null && <div className="muted pad">{t('common.loading')}</div>}
          {items && items.length === 0 && <div className="muted pad">{t('notif.empty')}</div>}
          <ul className="bell-list">
            {items?.map((n) => (
              <li key={n.id}>
                <button type="button" className={`bell-item ${n.isRead ? '' : 'unread'}`} onClick={() => openItem(n)}>
                  <span>{notificationText(n, t, lang)}</span>
                  <small className="muted">{formatDate(n.createdAt)}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
