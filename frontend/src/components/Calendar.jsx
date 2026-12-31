import { useState } from 'react';
import { useLoad } from '../api/hooks.js';
import { useI18n } from '../i18n/index.jsx';
import { groupByDay, monthDays, monthOf, shiftMonth, weekStartOf } from '../lib/calendar.js';
import { formatDay, toDayString } from '../lib/dates.js';
import { dueState } from '../lib/dueDates.js';
import Icon from './Icon.jsx';
import { DueBadge, ErrorBox, Modal, PriorityIcon, Spinner } from './ui.jsx';

const PER_DAY = 3; // more than this open in a dialog

/**
 * One month of issues on their due dates, coloured like the due date badges.
 * On a narrow screen it becomes a list of the days that have work (styles.css).
 * @param fetchRange  (from, to) => Promise<{ data, total }>
 * @param deps        reload when one of these changes
 * @param onOpen      called with the issue that was clicked
 * @param extra       optional (issue) => text shown after the title in the day dialog
 */
export default function Calendar({ fetchRange, deps, onOpen, extra }) {
  const { t, lang } = useI18n();
  const today = toDayString();
  const [month, setMonth] = useState(monthOf(today));
  const [openDay, setOpenDay] = useState(null);
  const locale = lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB';
  const days = monthDays(month, weekStartOf(lang));
  const { data, error, loading, reload } = useLoad(() => fetchRange(days[0], days[days.length - 1]), [month, lang, ...deps]);

  const byDay = groupByDay(data?.data ?? []);
  const format = (day, options) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
  const inMonth = (data?.data ?? []).filter((i) => monthOf(i.dueDate) === month).length;
  const open = (issue) => { setOpenDay(null); onOpen(issue); };

  return (
    <div className="cal">
      <div className="toolbar cal-head">
        <button type="button" className="btn btn-small" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t('calendar.prev')}><span className="cal-arrow">‹</span></button>
        <button type="button" className="btn btn-small" onClick={() => setMonth(shiftMonth(month, 1))} aria-label={t('calendar.next')}><span className="cal-arrow">›</span></button>
        <button type="button" className="btn btn-small" onClick={() => setMonth(monthOf(today))} disabled={month === monthOf(today)}>{t('calendar.today')}</button>
        <h2 aria-live="polite">{format(`${month}-01`, { month: 'long', year: 'numeric' })}</h2>
        {data && <span className="muted small">{t('calendar.count', { n: inMonth })}</span>}
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data && (
        <>
          {data.total > data.data.length && <p className="alert alert-error">{t('calendar.limited', { n: data.data.length, total: data.total })}</p>}
          <div className="cal-grid" aria-busy={loading}>
            {days.slice(0, 7).map((d) => <div key={d} className="cal-weekday">{format(d, { weekday: 'long' })}</div>)}
            {days.map((d) => {
              const list = byDay.get(d) ?? [];
              return (
                <div key={d} className={`cal-day ${monthOf(d) === month ? '' : 'other'} ${d === today ? 'today' : ''} ${list.length ? '' : 'empty-day'}`}>
                  <div className="cal-date"><span className="cal-num">{+d.slice(8)}</span><span className="cal-long">{format(d, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
                  {list.slice(0, PER_DAY).map((i) => (
                    <button key={i.id} type="button" className={`cal-item cal-${dueState(i.dueDate, today, i.statusCategory === 'DONE')}`} onClick={() => open(i)} title={`${i.key} ${i.title}${i.assignee?.name ? ` · ${i.assignee.name}` : ''}`}>
                      <bdi className="cal-key">{i.key}</bdi> <bdi>{i.title}</bdi>
                    </button>
                  ))}
                  {list.length > PER_DAY && <button type="button" className="link-btn small" onClick={() => setOpenDay(d)}>{t('calendar.more', { n: list.length - PER_DAY })}</button>}
                </div>
              );
            })}
          </div>
          {inMonth === 0 && <p className="muted center pad">{t('calendar.empty')}</p>}
          <p className="cal-legend muted small">
            <span><i className="cal-swatch cal-overdue" />{t('calendar.legendOverdue')}</span>
            <span><i className="cal-swatch cal-soon" />{t('calendar.legendSoon')}</span>
            <span><i className="cal-swatch cal-later" />{t('calendar.legendLater')}</span>
            <span><i className="cal-swatch cal-done" />{t('calendar.legendDone')}</span>
          </p>
        </>
      )}
      {openDay && (
        <Modal title={formatDay(openDay, locale)} onClose={() => setOpenDay(null)}>
          <ul className="subtask-list">
            {(byDay.get(openDay) ?? []).map((i) => (
              <li key={i.id}>
                <PriorityIcon priority={i.priority} />
                <button type="button" className="link-btn" onClick={() => open(i)}><bdi>{i.key}</bdi> <bdi>{i.title}</bdi></button>
                <span className="muted small">{extra?.(i)}</span>
                <DueBadge issue={i} compact />
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}

/** Two buttons: the page as a list or as a calendar. */
export function ViewSwitch({ view, onChange }) {
  const { t } = useI18n();
  return (
    <div className="seg" role="group" aria-label={t('calendar.view')}>
      {[['list', 'list'], ['calendar', 'calendar']].map(([id, icon]) => (
        <button key={id} type="button" className={view === id ? 'on' : ''} aria-pressed={view === id} onClick={() => onChange(id)}><Icon name={icon} size={15} />{t(`calendar.view.${id}`)}</button>
      ))}
    </div>
  );
}
