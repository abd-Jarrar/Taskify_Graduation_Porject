import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, post } from '../api/client.js';
import { useLoad, useDebounced } from '../api/hooks.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Icon from '../components/Icon.jsx';
import { colorFor, EmptyState, ErrorBox, Field, Modal, Pagination, RoleBadge, Spinner } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';

function CreateProjectModal({ onClose }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', key: '', description: '' });
  const [keyTouched, setKeyTouched] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Suggest a key from the name until the user types their own.
  const suggest = (name) => name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
  const onName = (e) => {
    const name = e.target.value;
    setForm((f) => ({ ...f, name, key: keyTouched ? f.key : suggest(name) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const p = await post('/projects', { name: form.name.trim(), key: form.key.trim(), description: form.description.trim() });
      navigate(`/projects/${p.id}`);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Modal title={t('projects.create')} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label={t('projects.name')}>
          <input value={form.name} onChange={onName} required minLength={2} maxLength={100} autoFocus />
        </Field>
        <Field label={t('projects.key')} hint={t('projects.keyHint')}>
          <input
            value={form.key}
            onChange={(e) => { setKeyTouched(true); setForm((f) => ({ ...f, key: e.target.value.toUpperCase() })); }}
            required pattern="[A-Za-z][A-Za-z0-9]{1,9}" maxLength={10} dir="ltr"
          />
        </Field>
        <Field label={t('projects.description')}>
          <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} maxLength={2000} rows={3} />
        </Field>
        <p className="muted small">{t('projects.defaultTypes')}</p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{t('common.create')}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function ProjectsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const isAdmin = user?.globalRole === 'ADMIN';
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState('mine');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebounced(search);
  const { data, error, loading, reload } = useLoad(
    () => get('/projects', { search: q, scope, page, pageSize: 12 }),
    [q, scope, page],
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('projects.title')}</h1>
          <p className="muted">{t('projects.subtitle')}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />{t('projects.create')}</button>
      </div>
      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" size={16} />
          <input type="search" placeholder={t('common.search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {isAdmin && (
          <select value={scope} onChange={(e) => { setScope(e.target.value); setPage(1); }}>
            <option value="mine">{t('projects.scopeMine')}</option>
            <option value="all">{t('projects.scopeAll')}</option>
          </select>
        )}
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      {data && data.data.length === 0 && (
        <EmptyState icon="folder" title={q ? t('projects.noMatch') : t('projects.empty')}>
          {!q && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />{t('projects.create')}</button>}
        </EmptyState>
      )}
      <div className="grid">
        {data?.data.map((p) => {
          const [bg, fg] = colorFor(p.key);
          return (
            <Link key={p.id} to={`/projects/${p.id}`} className="card project-card">
              <div className="project-card-head">
                <span className="project-tile" style={{ background: bg, color: fg }} dir="ltr">{p.key.slice(0, 3)}</span>
                <RoleBadge role={p.myRole} />
              </div>
              <h3>{p.name}</h3>
              <p className="muted clamp">{p.description || t('projects.noDescription')}</p>
              <div className="project-card-foot"><Icon name="users" size={14} />{t('projects.members', { n: p.memberCount })}<span className="key-tag" dir="ltr">{p.key}</span></div>
            </Link>
          );
        })}
      </div>
      <Pagination pagination={data?.pagination} onPage={setPage} />
      {creating && <CreateProjectModal onClose={() => setCreating(false)} />}
    </div>
  );
}
