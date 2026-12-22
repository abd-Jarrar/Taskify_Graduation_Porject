import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';
import {
  addStatus, BOX_H, BOX_W, CATEGORIES, CATEGORY_COLORS, cleanStatusName, hasArrow, MAX_STATUSES, removeStatus, toggleArrow, validateWorkflow,
} from '../lib/workflow.js';
import Icon from './Icon.jsx';

/*
 * The workflow map: each box is a status, each arrow an allowed move.
 *  - Drag a box to move it.
 *  - Drag from the ● on a box to another box to draw an arrow (drawing an existing arrow again removes it).
 *  - Click an arrow, then ✕ or the Delete key, to remove it.
 *  - Click a box to edit it on the side: name, colour, category, start status, "can move to" (the same arrows,
 *    as checkboxes, for keyboards and touch screens) and delete. Arrow keys nudge the selected box.
 * The map is always laid out left-to-right, also in Arabic, so positions mean the same for everyone.
 *
 * Props: value (editor state, see lib/workflow.js), onChange(state), readOnly, counts ({ key: issues }).
 */
const GRID = 10;
const snap = (v) => Math.max(0, Math.round(v / GRID) * GRID);
const center = (s) => ({ x: s.x + BOX_W / 2, y: s.y + BOX_H / 2 });

/** Where the line from the box's centre toward `p` leaves the box. */
function edge(s, p) {
  const c = center(s);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const scale = Math.min((BOX_W / 2 + 4) / Math.abs(dx || 1e-9), (BOX_H / 2 + 4) / Math.abs(dy || 1e-9));
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}

/** The path of an arrow; a two-way pair bends apart so both arrows stay visible and clickable. */
function arrowPath(a, b, bend) {
  const ca = center(a);
  const cb = center(b);
  if (!bend) {
    const p1 = edge(a, cb);
    const p2 = edge(b, ca);
    return { d: `M${p1.x},${p1.y} L${p2.x},${p2.y}`, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } };
  }
  const len = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1;
  const ctrl = { x: (ca.x + cb.x) / 2 + ((cb.y - ca.y) / len) * 28, y: (ca.y + cb.y) / 2 - ((cb.x - ca.x) / len) * 28 };
  const p1 = edge(a, ctrl);
  const p2 = edge(b, ctrl);
  return {
    d: `M${p1.x},${p1.y} Q${ctrl.x},${ctrl.y} ${p2.x},${p2.y}`,
    mid: { x: 0.25 * p1.x + 0.5 * ctrl.x + 0.25 * p2.x, y: 0.25 * p1.y + 0.5 * ctrl.y + 0.25 * p2.y },
  };
}

export default function WorkflowEditor({ value, onChange, readOnly = false, counts }) {
  const { t } = useI18n();
  const canvasRef = useRef(null);
  const [selected, setSelected] = useState(null); // ref of the selected box
  const [arrow, setArrow] = useState(null); // { from, to } of the selected arrow
  const [drag, setDrag] = useState(null); // { kind: 'move', ref, dx, dy } | { kind: 'link', from, x, y }
  const latest = useRef(value);
  latest.current = value;

  const byRef = new Map(value.statuses.map((s) => [s.ref, s]));
  const problems = validateWorkflow(value);
  const width = Math.max(720, ...value.statuses.map((s) => s.x + BOX_W + 60));
  const height = Math.max(300, ...value.statuses.map((s) => s.y + BOX_H + 60));
  const sel = selected ? byRef.get(selected) : null;

  const point = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left + canvasRef.current.scrollLeft, y: e.clientY - r.top + canvasRef.current.scrollTop };
  };
  const boxAt = (p) => value.statuses.find((s) => p.x >= s.x && p.x <= s.x + BOX_W && p.y >= s.y && p.y <= s.y + BOX_H);
  const update = (ref, patch) => onChange({ ...latest.current, statuses: latest.current.statuses.map((s) => (s.ref === ref ? { ...s, ...patch } : s)) });

  // Dragging continues outside the box, so listen on the window while a drag is on.
  useEffect(() => {
    if (!drag) return undefined;
    const move = (e) => {
      const p = point(e);
      if (drag.kind === 'move') update(drag.ref, { x: snap(p.x - drag.dx), y: snap(p.y - drag.dy) });
      else setDrag((d) => ({ ...d, x: p.x, y: p.y }));
    };
    const up = (e) => {
      if (drag.kind === 'link') {
        const target = boxAt(point(e));
        if (target && target.ref !== drag.from) {
          onChange(toggleArrow(latest.current, drag.from, target.ref));
          setArrow(null);
        }
      }
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }); // re-bound every render so the handlers see the current state

  const onKey = (e) => {
    if (readOnly || e.target.closest('input, select, textarea')) return;
    if (arrow && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      onChange(toggleArrow(value, arrow.from, arrow.to));
      setArrow(null);
      return;
    }
    const step = { ArrowLeft: [-GRID, 0], ArrowRight: [GRID, 0], ArrowUp: [0, -GRID], ArrowDown: [0, GRID] }[e.key];
    if (sel && step) {
      e.preventDefault();
      update(sel.ref, { x: Math.max(0, sel.x + step[0]), y: Math.max(0, sel.y + step[1]) });
    }
  };

  const add = () => {
    const { state, ref } = addStatus(value, { name: t('workflow.newStatus', { n: value.statuses.length + 1 }) });
    onChange(state);
    setSelected(ref);
    setArrow(null);
  };

  const remove = (ref) => {
    onChange(removeStatus(value, ref));
    setSelected(null);
  };

  const categoryLabel = (c) => t(`workflow.category.${c}`);
  const outgoing = (ref) => value.transitions.filter((x) => x.from === ref).map((x) => byRef.get(x.to)?.name).filter(Boolean);

  return (
    <div className="wf" dir="ltr">
      {!readOnly && (
        <div className="wf-toolbar">
          <button type="button" className="btn btn-small" onClick={add} disabled={value.statuses.length >= MAX_STATUSES}>
            <Icon name="plus" size={14} />{t('workflow.addStatus')}
          </button>
          <span className="muted small">{t('workflow.howTo')}</span>
        </div>
      )}
      <div className="wf-body">
        <div
          ref={canvasRef}
          className={`wf-canvas ${drag?.kind === 'link' ? 'linking' : ''}`}
          tabIndex={-1}
          onKeyDown={onKey}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget || e.target.tagName === 'svg') { setSelected(null); setArrow(null); }
          }}
        >
          <svg width={width} height={height} className="wf-svg" aria-hidden="true">
            <defs>
              <marker id="wf-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="wf-head" />
              </marker>
              <marker id="wf-head-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="wf-head on" />
              </marker>
            </defs>
            {value.transitions.map((x) => {
              const a = byRef.get(x.from);
              const b = byRef.get(x.to);
              if (!a || !b) return null;
              const on = arrow?.from === x.from && arrow?.to === x.to;
              const related = sel && (x.from === sel.ref || x.to === sel.ref);
              const { d } = arrowPath(a, b, hasArrow(value, x.to, x.from));
              return (
                <g key={`${x.from}>${x.to}`} className={`wf-arrow ${on ? 'on' : ''} ${related ? 'related' : ''}`}>
                  <path d={d} className="wf-line" markerEnd={`url(#${on ? 'wf-head-on' : 'wf-head'})`} />
                  {!readOnly && (
                    <path d={d} className="wf-hit" onPointerDown={(e) => { e.stopPropagation(); setArrow({ from: x.from, to: x.to }); setSelected(null); canvasRef.current.focus(); }} />
                  )}
                </g>
              );
            })}
            {drag?.kind === 'link' && byRef.get(drag.from) && (() => {
              const p1 = edge(byRef.get(drag.from), drag);
              return <line x1={p1.x} y1={p1.y} x2={drag.x} y2={drag.y} className="wf-line wf-draft" markerEnd="url(#wf-head-on)" />;
            })()}
          </svg>

          {arrow && !readOnly && byRef.get(arrow.from) && byRef.get(arrow.to) && (() => {
            const { mid } = arrowPath(byRef.get(arrow.from), byRef.get(arrow.to), hasArrow(value, arrow.to, arrow.from));
            return (
              <button
                type="button" className="wf-arrow-del" style={{ left: mid.x - 12, top: mid.y - 12 }}
                title={t('workflow.removeArrow', { from: byRef.get(arrow.from).name, to: byRef.get(arrow.to).name })}
                aria-label={t('workflow.removeArrow', { from: byRef.get(arrow.from).name, to: byRef.get(arrow.to).name })}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { onChange(toggleArrow(value, arrow.from, arrow.to)); setArrow(null); }}
              >
                <Icon name="x" size={13} />
              </button>
            );
          })()}

          {value.statuses.map((s) => {
            const isStart = s.ref === value.start;
            const n = counts && s.key ? counts[s.key] : undefined;
            return (
              <div
                key={s.ref}
                className={`wf-box ${selected === s.ref ? 'on' : ''} ${drag?.kind === 'link' && drag.from !== s.ref ? 'target' : ''}`}
                style={{ left: s.x, top: s.y, width: BOX_W, height: BOX_H, borderColor: s.color }}
                role="button"
                tabIndex={0}
                aria-label={`${s.name} (${categoryLabel(s.category)})`}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(s.ref); setArrow(null); } }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelected(s.ref);
                  setArrow(null);
                  if (readOnly) return;
                  const p = point(e);
                  setDrag({ kind: 'move', ref: s.ref, dx: p.x - s.x, dy: p.y - s.y });
                }}
              >
                <span className="wf-strip" style={{ background: s.color }} />
                {isStart && <span className="wf-start" title={t('workflow.start')}>▶ {t('workflow.start')}</span>}
                <span className="wf-name" title={s.name}>{cleanStatusName(s.name) || '—'}</span>
                <span className="wf-cat">
                  {categoryLabel(s.category)}
                  {n !== undefined && <span className="wf-count" title={t('workflow.issueCount', { n })}>{n}</span>}
                </span>
                {!readOnly && (
                  <span
                    className="wf-handle"
                    title={t('workflow.dragArrow')}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const p = point(e);
                      setSelected(null);
                      setArrow(null);
                      setDrag({ kind: 'link', from: s.ref, x: p.x, y: p.y });
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {sel && (
          <aside className="wf-panel" dir="auto">
            {readOnly ? (
              <>
                <h4>{sel.name}</h4>
                <p className="muted small">{categoryLabel(sel.category)}{sel.ref === value.start ? ` · ${t('workflow.start')}` : ''}</p>
                <div className="field-label">{t('workflow.canMoveTo')}</div>
                <p className="small">{outgoing(sel.ref).join(', ') || t('workflow.finalStatus')}</p>
              </>
            ) : (
              <>
                <label className="field">
                  <span className="field-label">{t('workflow.name')}</span>
                  <input
                    value={sel.name} maxLength={30} onChange={(e) => update(sel.ref, { name: e.target.value })}
                    // Inside the create-project form, Enter must not create the project.
                    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                  />
                </label>
                <div className="wf-row">
                  <label className="field">
                    <span className="field-label">{t('workflow.categoryLabel')}</span>
                    <select
                      value={sel.category}
                      onChange={(e) => {
                        const category = e.target.value;
                        // Keep a custom colour; swap only the default colour of the old category.
                        const color = sel.color.toUpperCase() === CATEGORY_COLORS[sel.category] ? CATEGORY_COLORS[category] : sel.color;
                        update(sel.ref, { category, color });
                      }}
                    >
                      {CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('workflow.color')}</span>
                    <input type="color" value={sel.color} onChange={(e) => update(sel.ref, { color: e.target.value.toUpperCase() })} />
                  </label>
                </div>
                <p className="field-hint">{t('workflow.categoryHint')}</p>
                <label className="check">
                  <input
                    type="radio" name="wf-start" checked={sel.ref === value.start} disabled={sel.category === 'DONE'}
                    onChange={() => onChange({ ...value, start: sel.ref })}
                  />
                  {t('workflow.makeStart')}
                </label>
                <fieldset className="wf-moves">
                  <legend className="field-label">{t('workflow.canMoveTo')}</legend>
                  {value.statuses.filter((o) => o.ref !== sel.ref).map((o) => (
                    <label key={o.ref} className="check">
                      <input type="checkbox" checked={hasArrow(value, sel.ref, o.ref)} onChange={() => onChange(toggleArrow(value, sel.ref, o.ref))} />
                      {o.name}
                    </label>
                  ))}
                  {!value.transitions.some((x) => x.from === sel.ref) && <p className="field-hint">{t('workflow.finalStatus')}</p>}
                </fieldset>
                <button
                  type="button" className="btn btn-small btn-danger-outline"
                  disabled={value.statuses.length <= 2}
                  onClick={() => remove(sel.ref)}
                >
                  <Icon name="trash" size={14} />{t('workflow.deleteStatus')}
                </button>
              </>
            )}
          </aside>
        )}
      </div>

      {!readOnly && problems.length > 0 && (
        <ul className="wf-problems" dir="auto">
          {problems.map((p, i) => <li key={i}>{t(`err.${p.code}`, { names: (p.names ?? []).join(', ') })}</li>)}
        </ul>
      )}
    </div>
  );
}
