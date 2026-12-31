import { useState } from 'react';
import { useI18n } from '../i18n/index.jsx';

/** Horizontal bars, one row per item. The value is written at the end of each bar (no legend: one measure). */
export function BarRows({ rows, color = 'var(--chart-1)' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bar-rows">
      {rows.map((r) => (
        <li key={r.key} className="bar-row">
          <span className="bar-label" title={r.label}>{r.label}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? color }} />
          </span>
          <span className="bar-value">{r.display ?? r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** About 7 day labels under a chart. The last day always has one, so a regular label that would run into it is dropped. */
function hasLabel(i, count) {
  const every = Math.max(1, Math.ceil(count / 7));
  const last = count - 1;
  return i === last || (i % every === 0 && last - i >= every);
}

/** Day labels are centred on their day but never cross the edge of a chart `width` wide. */
const LABEL_HALF = 32;
const labelX = (x, width) => Math.min(width - LABEL_HALF, Math.max(LABEL_HALF, x));

/**
 * Burndown: issues still to finish at the end of each day (solid) against the ideal pace (dashed).
 * days = [{ day, ideal, remaining | null }]. Hover or touch a day to read its values; a table view is below.
 */
export function Burndown({ days, formatDay }) {
  const { t } = useI18n();
  const [hover, setHover] = useState(null);
  const W = 640, H = 260, L = 36, R = 16, T = 14, B = 30;
  const top = Math.max(1, ...days.map((d) => Math.max(d.ideal, d.remaining ?? 0)));
  const x = (i) => L + (days.length === 1 ? (W - L - R) / 2 : (i / (days.length - 1)) * (W - L - R));
  const y = (v) => T + (1 - v / top) * (H - T - B);
  const known = days.map((d, i) => ({ ...d, i })).filter((d) => d.remaining !== null);
  const path = (pts) => pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const ideal = path(days.map((d, i) => ({ i, v: d.ideal })));
  const actual = path(known.map((d) => ({ i: d.i, v: d.remaining })));
  const ticks = [...new Set([0, Math.round(top / 2), top])];
  const h = hover !== null ? days[hover] : null;

  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * (days.length - 1));
    setHover(Math.min(days.length - 1, Math.max(0, days.length === 1 ? 0 : i)));
  };

  return (
    <figure className="burndown">
      <div className="legend">
        <span><i className="swatch solid" />{t('dashboard.remaining')}</span>
        <span><i className="swatch dashed" />{t('dashboard.ideal')}</span>
      </div>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('dashboard.burndown')} onMouseMove={move} onMouseLeave={() => setHover(null)} onTouchMove={(e) => move(e.touches[0] && { currentTarget: e.currentTarget, clientX: e.touches[0].clientX })}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
              <text x={L - 6} y={y(v) + 4} textAnchor="end" className="axis">{v}</text>
            </g>
          ))}
          {days.map((d, i) => hasLabel(i, days.length) && (
            <text key={d.day} x={labelX(x(i), W)} y={H - 8} textAnchor="middle" className="axis">{formatDay(d.day).replace(/\s?\d{4}$/, '')}</text>
          ))}
          <path d={ideal} className="line-ideal" fill="none" />
          <path d={actual} className="line-actual" fill="none" />
          {known.map((d) => <circle key={d.day} cx={x(d.i)} cy={y(d.remaining)} r={hover === d.i ? 5 : 4} className="dot-actual" />)}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="crosshair" />}
        </svg>
        {h && (
          <div className="chart-tip" style={{ insetInlineStart: `${(x(hover) / W) * 100}%` }}>
            <strong>{formatDay(h.day)}</strong>
            <div>{t('dashboard.remaining')}: {h.remaining ?? '–'}</div>
            <div>{t('dashboard.ideal')}: {h.ideal}</div>
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>{t('dashboard.table')}</summary>
        <table className="table">
          <thead><tr><th>{t('dashboard.day')}</th><th>{t('dashboard.remaining')}</th><th>{t('dashboard.ideal')}</th></tr></thead>
          <tbody>{days.map((d) => <tr key={d.day}><td>{formatDay(d.day)}</td><td>{d.remaining ?? '–'}</td><td>{d.ideal}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

/**
 * One column per day (a count over time). Hover or focus a column to read its value; the table view lists them all.
 * days = [{ day, n }]
 */
export function Columns({ days, formatDay, label }) {
  const { t } = useI18n();
  const [hover, setHover] = useState(null);
  const W = 640, H = 200, L = 30, R = 8, T = 10, B = 26;
  const max = Math.max(1, ...days.map((d) => d.n));
  const slot = (W - L - R) / days.length;
  const barW = Math.min(28, slot * 0.6);
  const h = hover !== null ? days[hover] : null;
  return (
    <figure className="burndown">
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
          {[0, max].map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={T + (1 - v / max) * (H - T - B)} y2={T + (1 - v / max) * (H - T - B)} className="grid" />
              <text x={L - 6} y={T + (1 - v / max) * (H - T - B) + 4} textAnchor="end" className="axis">{v}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const bh = (d.n / max) * (H - T - B);
            const cx = L + slot * i + slot / 2;
            return (
              <g key={d.day} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}>
                <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill="transparent" />
                <rect x={cx - barW / 2} y={H - B - bh} width={barW} height={Math.max(bh, d.n ? 2 : 0)} rx="4" className={`col ${hover === i ? 'on' : ''}`} />
                {hasLabel(i, days.length) && <text x={labelX(cx, W)} y={H - 8} textAnchor="middle" className="axis">{formatDay(d.day).replace(/\s?\d{4}$/, '')}</text>}
              </g>
            );
          })}
        </svg>
        {h && (
          <div className="chart-tip" style={{ insetInlineStart: `${((L + slot * hover + slot / 2) / W) * 100}%` }}>
            <strong>{formatDay(h.day)}</strong>
            <div>{label}: {h.n}</div>
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>{t('dashboard.table')}</summary>
        <table className="table">
          <thead><tr><th>{t('dashboard.day')}</th><th>{label}</th></tr></thead>
          <tbody>{days.map((d) => <tr key={d.day}><td>{formatDay(d.day)}</td><td>{d.n}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
