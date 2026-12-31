import { useEffect } from 'react';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';
import { statusOf } from '../lib/workflow.js';
import { daysLeft, dueState } from '../lib/dueDates.js';
import { formatDay, toDayString } from '../lib/dates.js';
import { scoreLevel } from '../lib/report.js';

export function EmptyState({ icon = 'inbox', title, children }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={26} /></span>
      <strong>{title}</strong>
      {children && <div className="empty-text">{children}</div>}
    </div>
  );
}

export function Spinner() {
  const { t } = useI18n();
  return <div className="spinner" role="status">{t('common.loading')}</div>;
}

export function ErrorBox({ error, onRetry }) {
  const { t, errorMessage } = useI18n();
  if (!error) return null;
  const details = Array.isArray(error.details) ? error.details : [];
  return (
    <div className="alert alert-error" role="alert">
      <div>{errorMessage(error)}</div>
      {details.length > 0 && (
        <ul>
          {details.map((d, i) => (
            <li key={i}>{d.field ? `${d.field}: ` : ''}{d.message}</li>
          ))}
        </ul>
      )}
      {onRetry && (
        <button type="button" className="btn btn-small" onClick={onRetry}>{t('common.retry')}</button>
      )}
    </div>
  );
}

export function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const { t } = useI18n();
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${wide === 'x' ? 'modal-xwide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}><Icon name="x" size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** A yes/no question in a dialog. `danger` makes the confirm button red; `children` show under the message. */
export function ConfirmDialog({ title, message, confirmLabel, danger = false, busy = false, onConfirm, onCancel, children }) {
  const { t } = useI18n();
  return (
    <Modal title={title} onClose={onCancel}>
      <p>{message}</p>
      {children}
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>{t('common.cancel')}</button>
        <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
          {confirmLabel || t('common.confirm')}
        </button>
      </div>
    </Modal>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

const PALETTE = [
  ['#e0e7ff', '#3730a3'], ['#dbeafe', '#1e40af'], ['#d1fae5', '#065f46'], ['#fef3c7', '#92400e'],
  ['#fce7f3', '#9d174d'], ['#ede9fe', '#5b21b6'], ['#ffedd5', '#9a3412'], ['#cffafe', '#155e75'],
];
/** The same text always gets the same colour pair (avatars, project tiles). */
export function colorFor(text) {
  let h = 0;
  for (const ch of String(text || '?')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function Avatar({ user, size = 28 }) {
  const name = user?.name || '?';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (user?.avatarUrl) return <img className="avatar" style={style} src={user.avatarUrl} alt="" />;
  const [bg, fg] = colorFor(user?.id || name);
  return <span className="avatar avatar-initials" style={{ ...style, background: bg, color: fg }} aria-hidden="true">{initials}</span>;
}

export function UserChip({ user }) {
  const { t } = useI18n();
  if (!user) return <span className="muted">{t('issue.unassigned')}</span>;
  return (
    <span className="user-chip">
      <Avatar user={user} size={22} />
      <span>{user.name || user.id}</span>
    </span>
  );
}

export function Pagination({ pagination, onPage }) {
  const { t } = useI18n();
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, totalPages, total } = pagination;
  return (
    <nav className="pagination" aria-label="pagination">
      <button type="button" className="btn btn-small" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t('common.prev')}</button>
      <span>{t('common.pageOf', { page, totalPages })} · {t('common.total', { total })}</span>
      <button type="button" className="btn btn-small" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>{t('common.next')}</button>
    </nav>
  );
}

const PRIORITY_CLASS = { LOW: 'gray', MEDIUM: 'amber', HIGH: 'red' };
const ROLE_CLASS = { MANAGER: 'purple', DEVELOPER: 'blue', VIEWER: 'gray', ADMIN: 'red', MEMBER: 'gray' };

/** A status in the project's own name and colour. `workflow` is project.workflow; old keys fall back to translations. */
export function StatusBadge({ status, workflow }) {
  const { t } = useI18n();
  const s = statusOf(workflow, status);
  return <span className="badge badge-status" style={{ '--status': s.color }}>{statusName(s, t)}</span>;
}

export const statusName = (s, t) => s?.name ?? t(`status.${s?.key}`);
const PRIORITY_ICON = { HIGH: 'up', MEDIUM: 'minus', LOW: 'down' };
export function PriorityBadge({ priority }) {
  const { t } = useI18n();
  return (
    <span className={`badge badge-${PRIORITY_CLASS[priority] || 'gray'}`}>
      <Icon name={PRIORITY_ICON[priority] || 'minus'} size={12} />{t(`priority.${priority}`)}
    </span>
  );
}

/** Only the arrow, for tight places such as board cards. */
export function PriorityIcon({ priority }) {
  const { t } = useI18n();
  return <span className={`prio-icon prio-${PRIORITY_CLASS[priority] || 'gray'}`} title={t(`priority.${priority}`)}><Icon name={PRIORITY_ICON[priority] || 'minus'} size={14} /></span>;
}
export function RoleBadge({ role }) {
  const { t } = useI18n();
  if (!role) return null;
  return <span className={`badge badge-${ROLE_CLASS[role] || 'gray'}`}>{t(`role.${role}`)}</span>;
}
export function TypeBadge({ type }) {
  if (!type) return null;
  return (
    <span className="type-badge" style={type.color ? { borderColor: type.color, color: type.color } : undefined}>
      {type.name}
    </span>
  );
}

/**
 * An issue's due date, coloured by urgency: red when overdue, amber when due today or soon.
 * Finished issues show the date plainly. `compact` (board cards) shows only the short date.
 * "Today" is the person's own calendar day.
 */
export function DueBadge({ issue, compact = false }) {
  const { t, lang } = useI18n();
  if (!issue?.dueDate) return compact ? null : <span className="muted">{t('due.none')}</span>;
  const today = toDayString();
  const state = dueState(issue.dueDate, today, issue.statusCategory === 'DONE');
  const date = formatDay(issue.dueDate, lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB');
  const left = daysLeft(issue.dueDate, today);
  const hint = {
    overdue: t('due.overdueBy', { n: -left }),
    today: t('due.today'),
    soon: t('due.inDays', { n: left }),
    later: t('due.inDays', { n: left }),
    done: t('due.finished'),
  }[state];
  return (
    <span className={`due due-${state}`} title={`${t('due.label')}: ${date} · ${hint}`}>
      <Icon name="clock" size={12} />
      {compact && issue.dueDate.slice(0, 4) === today.slice(0, 4) ? date.replace(/\s?\d{4}$/, '') : date}
      {!compact && (state === 'overdue' || state === 'today' || state === 'soon') && <span className="due-hint">{hint}</span>}
    </span>
  );
}

/** Smart priority: the server's score { total, priority, time }; the parts are in the tooltip, or beside it with `explain`. */
export function ScoreBadge({ score, explain = false }) {
  const { t } = useI18n();
  if (!score) return <span className="muted">–</span>;
  const parts = t('score.parts', { priority: score.priority, time: score.time });
  return (
    <span className="score-wrap" title={parts}>
      <span className={`score score-${scoreLevel(score.total)}`}>{score.total}</span>
      {explain && <span className="muted small">{parts}</span>}
    </span>
  );
}
