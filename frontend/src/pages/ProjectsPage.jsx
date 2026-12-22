import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, post } from '../api/client.js';
import { useLoad, useDebounced } from '../api/hooks.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Icon from '../components/Icon.jsx';
import { colorFor, EmptyState, ErrorBox, Field, Modal, Pagination, RoleBadge, Spinner, TypeBadge } from '../components/ui.jsx';
import { useI18n } from '../i18n/index.jsx';
import { buildTypeList, BUILT_IN_TYPES, checkTypeName, cleanTypeName, TYPE_COLORS } from '../lib/issueTypes.js';
import { defaultWorkflow, toPayload, validateWorkflow } from '../lib/workflow.js';
import WorkflowEditor from '../components/WorkflowEditor.jsx';

/** Which issue types the new project gets. `types` = { bug, story, custom, draft: { name, color } }. */
function IssueTypesPicker({ types, setTypes, error, onAdd }) {
  const { t } = useI18n();
  const { custom, draft } = types;
  const setDraft = (patch) => setTypes((s) => ({ ...s, draft: { ...s.draft, ...patch } }));
  const [task, bug, story] = BUILT_IN_TYPES;

  return (
    <fieldset className="types-picker">
      <legend className="field-label">{t('projects.types')}</legend>
      <div className="chips">
        <label className="check"><input type="checkbox" checked disabled /><TypeBadge type={task} /></label>
        <label className="check"><input type="checkbox" checked={types.bug} onChange={(e) => setTypes((s) => ({ ...s, bug: e.target.checked }))} /><TypeBadge type={bug} /></label>
        <label className="check"><input type="checkbox" checked={types.story} onChange={(e) => setTypes((s) => ({ ...s, story: e.target.checked }))} /><TypeBadge type={story} /></label>
      </div>
      {custom.length > 0 && (
        <ul className="chips type-list">
          {custom.map((x) => (
            <li key={x.name}>
              <TypeBadge type={x} />
              <button type="button" className="icon-btn" onClick={() => setTypes((s) => ({ ...s, custom: s.custom.filter((y) => y.name !== x.name) }))} title={t('projects.removeType', { name: x.name })} aria-label={t('projects.removeType', { name: x.name })}><Icon name="x" size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="inline-form">
        <input
          value={draft.name}
          onChange={(e) => setDraft({ name: e.target.value })}
          onKeyDown={(e) => {
            // Enter adds the type; it must not create the project.
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onAdd(); }
          }}
          placeholder={t('projects.typeName')} aria-label={t('projects.typeName')} maxLength={30}
        />
        <input type="color" value={draft.color} onChange={(e) => setDraft({ color: e.target.value })} title={t('projects.typeColor')} aria-label={t('projects.typeColor')} />
        <button type="button" className="btn" onClick={onAdd}>{t('projects.addType')}</button>
      </div>
      <ErrorBox error={error} />
      <p className="field-hint">{t('projects.typesHint')}</p>
    </fieldset>
  );
}

function CreateProjectModal({ onClose }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', key: '', description: '' });
  const [keyTouched, setKeyTouched] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [types, setTypes] = useState({ bug: true, story: true, custom: [], draft: { name: '', color: TYPE_COLORS[0] } });
  const [typeError, setTypeError] = useState(null);
  // Statuses and the arrows between them; starts as To Do -> In Progress -> Done and can be redrawn.
  const [workflow, setWorkflow] = useState(defaultWorkflow);
  const workflowOk = validateWorkflow(workflow).length === 0;

  /** Moves the typed name into the list. Returns the new list, or null when the name is refused. */
  const addType = () => {
    const code = checkTypeName(types.draft.name, types.custom);
    setTypeError(code ? { code } : null);
    if (code) return null;
    const custom = [...types.custom, { name: cleanTypeName(types.draft.name), color: types.draft.color }];
    setTypes((s) => ({ ...s, custom, draft: { name: '', color: TYPE_COLORS[custom.length % TYPE_COLORS.length] } }));
    return custom;
  };

  // Suggest a key from the name until the user types their own.
  const suggest = (name) => name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
  const onName = (e) => {
    const name = e.target.value;
    setForm((f) => ({ ...f, name, key: keyTouched ? f.key : suggest(name) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    // A name typed without pressing Add still counts, so it is not silently lost.
    const custom = types.draft.name.trim() ? addType() : types.custom;
    if (!custom) return;
    setBusy(true);
    setError(null);
    try {
      const p = await post('/projects', { name: form.name.trim(), key: form.key.trim(), description: form.description.trim(), issueTypes: buildTypeList({ ...types, custom }), workflow: toPayload(workflow) });
      navigate(`/projects/${p.id}`);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Modal title={t('projects.create')} onClose={onClose} wide="x">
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
        <IssueTypesPicker types={types} setTypes={setTypes} error={typeError} onAdd={addType} />
        <fieldset className="types-picker">
          <legend className="field-label">{t('workflow.title')}</legend>
          <p className="field-hint">{t('workflow.createHint')}</p>
          <WorkflowEditor value={workflow} onChange={setWorkflow} />
        </fieldset>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" disabled={busy || !workflowOk}>{t('common.create')}</button>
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
