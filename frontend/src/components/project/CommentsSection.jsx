import { useEffect, useMemo, useRef, useState } from 'react';
import { del, get, patch, post } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { activeMention, decodeBody, encodeMentions, toEditable } from '../../lib/mentions.js';
import { Avatar, ConfirmDialog, ErrorBox, Spinner } from '../ui.jsx';

const PAGE_SIZE = 20;

/** Comments of one issue, with @mention autocomplete over the project's members. */
export default function CommentsSection({ issueKey, members, canComment, onCountChange }) {
  const { t, formatDate } = useI18n();
  const [items, setItems] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async (page = 1, append = false) => {
    setError(null);
    try {
      const res = await get(`/issues/${issueKey}/comments`, { page, pageSize: PAGE_SIZE });
      setItems((cur) => (append && cur ? [...cur, ...res.data] : res.data));
      setPagination(res.pagination);
      onCountChange?.(res.pagination.total);
    } catch (err) {
      setError(err);
    }
  };
  useEffect(() => {
    setItems(null);
    setEditingId(null);
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueKey]);

  const add = async (body) => {
    const created = await post(`/issues/${issueKey}/comments`, { body });
    // Show it at once when the whole list is loaded; otherwise a reload keeps the order right.
    if (pagination && items.length >= pagination.total) {
      setItems((cur) => [...cur, created]);
      setPagination((p) => ({ ...p, total: p.total + 1 }));
      onCountChange?.(pagination.total + 1);
    } else {
      load(1);
    }
  };

  const save = async (id, body) => {
    const updated = await patch(`/issues/${issueKey}/comments/${id}`, { body });
    setItems((cur) => cur.map((c) => (c.id === id ? updated : c)));
    setEditingId(null);
  };

  const remove = async () => {
    setBusy(true);
    try {
      await del(`/issues/${issueKey}/comments/${deleting.id}`);
      setItems((cur) => cur.filter((c) => c.id !== deleting.id));
      setPagination((p) => ({ ...p, total: p.total - 1 }));
      onCountChange?.(pagination.total - 1);
      setDeleting(null);
    } catch (err) {
      setError(err);
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="comments">
      <h4>
        {t('comment.title')}
        {pagination && <span className="muted"> · {pagination.total}</span>}
      </h4>
      <ErrorBox error={error} />
      {!items && !error && <Spinner />}
      {items && items.length === 0 && <p className="muted small">{t('comment.empty')}</p>}
      <ul className="comment-list">
        {items?.map((c) => (
          <li key={c.id} className="comment">
            <Avatar user={c.author} size={30} />
            <div className="comment-main">
              <div className="comment-head">
                <strong>{c.author.name || t('comment.unknownUser')}</strong>
                <span className="muted small">{formatDate(c.createdAt)}</span>
                {c.edited && <span className="muted small">({t('comment.edited')})</span>}
              </div>
              {editingId === c.id ? (
                <Composer
                  members={members}
                  initial={toEditable(c.body, c.mentions, t('comment.unknownUser'))}
                  submitLabel={t('common.save')}
                  onCancel={() => setEditingId(null)}
                  onSubmit={(body) => save(c.id, body)}
                />
              ) : (
                <>
                  <p className="comment-body"><Body body={c.body} mentions={c.mentions} /></p>
                  {(c.permissions.canEdit || c.permissions.canDelete) && (
                    <div className="comment-actions">
                      {c.permissions.canEdit && <button type="button" className="link-btn" onClick={() => setEditingId(c.id)}>{t('common.edit')}</button>}
                      {c.permissions.canDelete && <button type="button" className="link-btn danger" onClick={() => setDeleting(c)}>{t('common.delete')}</button>}
                    </div>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {pagination && items && items.length < pagination.total && (
        <button type="button" className="btn btn-small" onClick={() => load(pagination.page + 1, true)}>{t('comment.loadMore')}</button>
      )}
      {canComment ? (
        <Composer members={members} submitLabel={t('comment.add')} onSubmit={add} />
      ) : (
        <p className="muted small">{t('comment.viewerNote')}</p>
      )}
      {deleting && (
        <ConfirmDialog danger title={t('comment.deleteTitle')} message={t('comment.deleteMessage')}
          confirmLabel={t('common.delete')} busy={busy} onCancel={() => setDeleting(null)} onConfirm={remove} />
      )}
    </section>
  );
}

function Body({ body, mentions }) {
  const { t } = useI18n();
  return decodeBody(body, mentions, t('comment.unknownUser')).map((p, i) =>
    p.type === 'mention' ? <span key={i} className="mention">@{p.name}</span> : <span key={i}>{p.text}</span>,
  );
}

/** Textarea with "@" autocomplete. Keeps the people picked, and encodes "@Name" to id tokens on submit. */
function Composer({ members, initial, submitLabel, onSubmit, onCancel }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [text, setText] = useState(initial?.text ?? '');
  const [chosen, setChosen] = useState(initial?.chosen ?? []);
  const [caret, setCaret] = useState(0);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  const active = activeMention(text, caret);
  const options = useMemo(() => {
    if (!active) return [];
    const q = active.query.toLowerCase();
    return members
      .filter((m) => m.userId !== user.id && (m.user.name || '').toLowerCase().includes(q))
      .slice(0, 6);
  }, [active?.query, active?.start, members, user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setIndex(0), [active?.query]);

  const pick = (m) => {
    const name = m.user.name || m.userId;
    const next = `${text.slice(0, active.start)}@${name} ${text.slice(caret)}`;
    const pos = active.start + name.length + 2;
    setText(next);
    setChosen((cur) => (cur.some((c) => c.id === m.userId) ? cur : [...cur, { id: m.userId, name }]));
    setCaret(pos);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  };

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(encodeMentions(text.trim(), chosen));
      if (!initial) {
        setText('');
        setChosen([]);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e) => {
    if (options.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => (i + 1) % options.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => (i - 1 + options.length) % options.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[index]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setCaret(0); return; }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
  };

  return (
    <div className="composer">
      <ErrorBox error={error} />
      <div className="composer-box">
        <textarea
          ref={ref}
          value={text}
          rows={initial ? 3 : 2}
          maxLength={5000}
          placeholder={t('comment.placeholder')}
          onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart); }}
          onSelect={(e) => setCaret(e.target.selectionStart)}
          onKeyDown={onKeyDown}
        />
        {options.length > 0 && (
          <ul className="mention-menu" role="listbox">
            {options.map((m, i) => (
              <li key={m.userId} role="option" aria-selected={i === index}>
                <button type="button" className={i === index ? 'active' : ''} onMouseDown={(e) => { e.preventDefault(); pick(m); }}>
                  <Avatar user={{ id: m.userId, name: m.user.name }} size={22} />
                  <span>{m.user.name || m.userId}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="actions">
        <span className="muted small hint">{t('comment.hint')}</span>
        {onCancel && <button type="button" className="btn btn-small" onClick={onCancel}>{t('common.cancel')}</button>}
        <button type="button" className="btn btn-primary btn-small" disabled={busy || !text.trim()} onClick={submit}>{submitLabel}</button>
      </div>
    </div>
  );
}
