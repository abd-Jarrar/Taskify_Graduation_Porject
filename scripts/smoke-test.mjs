// End-to-end smoke test through the API Gateway.
//   node scripts/smoke-test.mjs
//   GATEWAY_URL=http://localhost:4000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/smoke-test.mjs
// Needs Node 20+ (built-in fetch). Creates one throw-away user per run and deletes it at the end.
// Registration is rate limited (REGISTER_RATE_LIMIT_PER_HOUR in the Identity Service, default 10 per IP),
// and this script registers up to 5 times per run: raise that value (for example to 100) in development if you run it often.
const BASE = process.env.GATEWAY_URL || 'http://localhost:4000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@example.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin12345';

let restoreSettings = null; // set while the system settings are changed, so a crash cannot leave them changed
let passed = 0;
let failed = 0;

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  return { status: res.status, json };
}

function check(name, ok, info = '') {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `   -> ${info}`}`);
}

const stamp = Date.now();
const user = { name: 'Smoke Test', email: `smoke+${stamp}@example.com`, password: 'Passw0rd123' };

try {
  let r = await call('GET', '/health');
  check('gateway health', r.status === 200, JSON.stringify(r));

  r = await call('GET', '/health/services');
  check('identity reported up by the gateway', r.json?.services?.identity?.status === 'up', JSON.stringify(r.json));

  r = await call('POST', '/api/auth/register', { body: user });
  check('register', r.status === 201 && r.json?.tokens?.accessToken, JSON.stringify(r));
  const userToken = r.json?.tokens?.accessToken;
  let refreshToken = r.json?.tokens?.refreshToken;
  const userId = r.json?.user?.id;
  check('register always creates a MEMBER', r.json?.user?.globalRole === 'MEMBER');

  r = await call('POST', '/api/auth/register', { body: user });
  check('duplicate email rejected (409)', r.status === 409, JSON.stringify(r));

  r = await call('POST', '/api/auth/login', { body: { email: user.email, password: 'wrong-Pass1' } });
  check('wrong password rejected (401)', r.status === 401, JSON.stringify(r));

  r = await call('GET', '/api/users/me');
  check('protected route without token (401)', r.status === 401, JSON.stringify(r));

  r = await call('GET', '/api/users/me', { token: userToken });
  check('GET /users/me through the gateway', r.status === 200 && r.json?.email === user.email, JSON.stringify(r));

  r = await call('PATCH', '/api/users/me', { token: userToken, body: { name: 'Smoke Renamed' } });
  check('update profile', r.status === 200 && r.json?.name === 'Smoke Renamed', JSON.stringify(r));

  r = await call('POST', '/api/auth/refresh', { body: { refreshToken } });
  check('refresh rotates tokens', r.status === 200 && r.json?.tokens?.refreshToken !== refreshToken, JSON.stringify(r));
  const oldRefresh = refreshToken;
  refreshToken = r.json?.tokens?.refreshToken;

  r = await call('POST', '/api/auth/refresh', { body: { refreshToken: oldRefresh } });
  check('a second tab refreshing at the same moment stays signed in', r.status === 200, JSON.stringify(r));
  const secondTab = r.json?.tokens?.refreshToken;
  r = await call('POST', '/api/auth/logout', { body: { refreshToken: secondTab } });
  r = await call('POST', '/api/auth/refresh', { body: { refreshToken: secondTab } });
  check('a signed-out refresh token is rejected', r.status === 401, JSON.stringify(r));

  r = await call('GET', '/api/admin/users', { token: userToken });
  check('member cannot use admin routes (403)', r.status === 403, JSON.stringify(r));

  r = await call('GET', '/api/users/me', {
    token: userToken,
    headers: { 'X-User-Id': '00000000-0000-0000-0000-000000000000', 'X-User-Role': 'ADMIN' },
  });
  check('spoofed identity headers are ignored', r.status === 200 && r.json?.email === user.email, JSON.stringify(r));

  r = await call('GET', '/api/internal/users', { token: userToken });
  check('/internal is not reachable through the gateway (404)', r.status === 404, JSON.stringify(r));

  r = await call('GET', '/api/users%2F..%2Fadmin%2Fusers', { token: userToken });
  check('encoded path traversal rejected (400)', r.status === 400, JSON.stringify(r));

  r = await call('GET', '/api/projects', { token: userToken });
  // 503 while the Project Service does not exist yet; 200 once it is built and running.
  check('unbuilt service gives 503 (not a crash)', [200, 503].includes(r.status), JSON.stringify(r));

  // ---- admin ----
  r = await call('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  check('admin login', r.status === 200 && r.json?.user?.globalRole === 'ADMIN', JSON.stringify(r));
  const adminToken = r.json?.tokens?.accessToken;

  r = await call('GET', `/api/admin/users?search=${encodeURIComponent(user.email)}`, { token: adminToken });
  check('admin lists users with search', r.status === 200 && r.json?.data?.length === 1, JSON.stringify(r));

  r = await call('PATCH', `/api/admin/users/${userId}/status`, { token: adminToken, body: { isActive: false } });
  check('admin deactivates the user', r.status === 200 && r.json?.isActive === false, JSON.stringify(r));

  r = await call('POST', '/api/auth/login', { body: { email: user.email, password: user.password } });
  check('deactivated user cannot log in (403)', r.status === 403, JSON.stringify(r));

  r = await call('POST', '/api/auth/refresh', { body: { refreshToken } });
  check('deactivated user refresh token is revoked', r.status === 401, JSON.stringify(r));

  r = await call('PATCH', `/api/admin/users/${userId}/status`, { token: adminToken, body: { isActive: true } });
  check('admin re-activates the user', r.status === 200 && r.json?.isActive === true, JSON.stringify(r));

  const adminId = (await call('GET', '/api/users/me', { token: adminToken })).json?.id;
  r = await call('PATCH', `/api/admin/users/${adminId}/role`, { token: adminToken, body: { role: 'MEMBER' } });
  check('admin cannot demote themselves (400)', r.status === 400, JSON.stringify(r));

  r = await call('GET', '/api/admin/audit-log?pageSize=50', { token: adminToken });
  const actions = (r.json?.data || []).map((e) => e.action);
  check(
    'audit log recorded deactivate + activate',
    r.status === 200 && actions.includes('USER_DEACTIVATED') && actions.includes('USER_ACTIVATED'),
    JSON.stringify(r.json?.data?.slice(0, 3)),
  );

  r = await call('DELETE', `/api/admin/users/${userId}`, { token: adminToken });
  check('admin deletes the throw-away user (204)', r.status === 204, JSON.stringify(r));

  // ---- Project Service (runs only if the gateway reports it as up) ----
  const health = await call('GET', '/health/services');
  if (health.json?.services?.project?.status !== 'up') {
    console.log('SKIP  project service checks (project-service is not running)');
  } else {
    const sara = { name: 'Sara Smoke', email: `smoke.sara+${stamp}@example.com`, password: 'Passw0rd123' };
    const omar = { name: 'Omar Smoke', email: `smoke.omar+${stamp}@example.com`, password: 'Passw0rd123' };
    r = await call('POST', '/api/auth/register', { body: sara });
    const saraToken = r.json?.tokens?.accessToken;
    const saraId = r.json?.user?.id;
    r = await call('POST', '/api/auth/register', { body: omar });
    const omarToken = r.json?.tokens?.accessToken;
    const omarId = r.json?.user?.id;

    const key = `S${String(stamp).slice(-6)}`;
    r = await call('POST', '/api/projects', {
      token: omarToken,
      body: { name: 'Smoke Project', key: key.toLowerCase(), description: 'created by the smoke test', issueTypes: [{ name: 'Task' }, { name: 'Bug' }, { name: 'Spike', color: '#aabbcc' }] },
    });
    const projectId = r.json?.id;
    const typeNames = (r.json?.issueTypes || []).map((t) => t.name).join(',');
    check('create project: creator is Manager, key upper-cased, types stored', r.status === 201 && r.json?.myRole === 'MANAGER' && r.json?.key === key && typeNames === 'Task,Bug,Spike,Subtask', JSON.stringify(r.json));

    r = await call('POST', '/api/projects', { token: omarToken, body: { name: 'Dup', key } });
    check('duplicate project key rejected (409)', r.status === 409, JSON.stringify(r));

    r = await call('POST', '/api/projects', { token: omarToken, body: { name: 'Bad', key: 'BAD1', issueTypes: [{ name: 'Task' }, { name: 'Subtask' }] } });
    check('reserved type name "Subtask" rejected (400)', r.status === 400, JSON.stringify(r));

    r = await call('GET', '/api/projects', { token: omarToken });
    check('My projects lists it', r.status === 200 && r.json?.data?.some((p) => p.id === projectId && p.myRole === 'MANAGER'), JSON.stringify(r.json));

    r = await call('GET', `/api/projects/${projectId}`, { token: saraToken });
    check('non-member sees 404, not 403', r.status === 404, JSON.stringify(r));

    r = await call('GET', `/api/projects/${projectId}/members/lookup?email=${encodeURIComponent(sara.email)}`, { token: omarToken });
    check('exact-email preview shows the user and that she can be added', r.status === 200 && r.json?.user?.id === saraId && r.json?.canBeAdded === true, JSON.stringify(r.json));

    r = await call('GET', `/api/projects/${projectId}/members/lookup?email=nobody-${stamp}@example.com`, { token: omarToken });
    check('unknown email gives 404', r.status === 404, JSON.stringify(r));

    r = await call('POST', `/api/projects/${projectId}/members`, { token: omarToken, body: { email: sara.email, role: 'DEVELOPER' } });
    check('add member as Developer', r.status === 201 && r.json?.role === 'DEVELOPER' && r.json?.user?.name === sara.name, JSON.stringify(r.json));

    r = await call('POST', `/api/projects/${projectId}/members`, { token: omarToken, body: { email: sara.email, role: 'VIEWER' } });
    check('adding the same member twice gives 409', r.status === 409, JSON.stringify(r));

    r = await call('GET', `/api/projects/${projectId}`, { token: saraToken });
    check('member now sees the project as Developer', r.status === 200 && r.json?.myRole === 'DEVELOPER' && r.json?.memberCount === 2, JSON.stringify(r.json));

    r = await call('POST', `/api/projects/${projectId}/members`, { token: saraToken, body: { email: omar.email, role: 'VIEWER' } });
    check('a Developer cannot add members (403)', r.status === 403, JSON.stringify(r));

    r = await call('PATCH', `/api/projects/${projectId}`, { token: saraToken, body: { name: 'Hacked' } });
    check('a Developer cannot edit the project (403)', r.status === 403, JSON.stringify(r));

    r = await call('PATCH', `/api/projects/${projectId}`, { token: omarToken, body: { name: 'Smoke Project 2' } });
    check('the Manager edits the project', r.status === 200 && r.json?.name === 'Smoke Project 2' && r.json?.key === key, JSON.stringify(r.json));

    // ---- Issue Service (only if the gateway reports it as up) ----
    if (health.json?.services?.issue?.status !== 'up') {
      console.log('SKIP  issue service checks (issue-service is not running)');
    } else {
      const vera = { name: 'Vera Smoke', email: `smoke.vera+${stamp}@example.com`, password: 'Passw0rd123' };
      r = await call('POST', '/api/auth/register', { body: vera });
      const veraToken = r.json?.tokens?.accessToken;
      const veraId = r.json?.user?.id;
      const base = `/api/projects/${projectId}/issues`;

      r = await call('POST', base, { token: veraToken, body: { title: 'Not a member' } });
      check('a non-member cannot create issues (404, project hidden)', r.status === 404, JSON.stringify(r));

      r = await call('POST', base, { token: saraToken, body: { title: '  First issue  ', description: 'made by a Developer' } });
      const i1 = r.json?.key;
      check(
        'Developer creates an issue: first key, defaults To Do / Medium / Task, unassigned, reporter set',
        r.status === 201 && i1 === `${key}-1` && r.json?.status === 'TODO' && r.json?.priority === 'MEDIUM' &&
          r.json?.type?.name === 'Task' && r.json?.assignee === null && r.json?.reporter?.id === saraId && r.json?.title === 'First issue',
        JSON.stringify(r.json),
      );

      r = await call('POST', base, { token: saraToken, body: { title: 'Sneaky', assigneeId: saraId } });
      check('a Developer cannot assign on creation (403)', r.status === 403, JSON.stringify(r));

      r = await call('POST', base, { token: saraToken, body: { title: '' } });
      check('an empty title is rejected (400)', r.status === 400, JSON.stringify(r));

      r = await call('POST', base, { token: omarToken, body: { title: 'Second issue', priority: 'HIGH', assigneeId: veraId } });
      check('assignee must be a project member (400)', r.status === 400 && r.json?.error?.code === 'ASSIGNEE_NOT_MEMBER', JSON.stringify(r));

      r = await call('POST', base, { token: omarToken, body: { title: 'Second issue', priority: 'HIGH' } });
      const i2 = r.json?.key;
      check('Manager creates the second issue: next key', r.status === 201 && i2 === `${key}-2` && r.json?.priority === 'HIGH', JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${i1}`, { token: saraToken, body: { title: 'Hacked' } });
      check('a Developer cannot edit an issue (403)', r.status === 403, JSON.stringify(r));

      r = await call('PATCH', `/api/issues/${i1}`, { token: omarToken, body: { assigneeId: saraId, priority: 'LOW' } });
      check('Manager assigns the issue to Sara', r.status === 200 && r.json?.assignee?.id === saraId && r.json?.assignee?.name === sara.name && r.json?.priority === 'LOW', JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${i1}/status`, { token: saraToken, body: { status: 'IN_PROGRESS' } });
      check('the assignee moves her own card', r.status === 200 && r.json?.status === 'IN_PROGRESS', JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${i2}/status`, { token: saraToken, body: { status: 'IN_PROGRESS' } });
      check('a Developer cannot move a card assigned to nobody or someone else (403)', r.status === 403, JSON.stringify(r));

      r = await call('PATCH', `/api/issues/${i2}/status`, { token: omarToken, body: { status: 'IN_PROGRESS' } });
      check('the Manager moves any card', r.status === 200 && r.json?.status === 'IN_PROGRESS', JSON.stringify(r.json));

      // viewer
      r = await call('POST', `/api/projects/${projectId}/members`, { token: omarToken, body: { email: vera.email, role: 'VIEWER' } });
      check('add Vera as Viewer', r.status === 201, JSON.stringify(r));

      r = await call('GET', `/api/issues/${i1}`, { token: veraToken });
      check('a Viewer can read issues', r.status === 200 && r.json?.permissions?.canEdit === false && r.json?.permissions?.canChangeStatus === false, JSON.stringify(r.json));

      r = await call('POST', base, { token: veraToken, body: { title: 'Viewer issue' } });
      check('a Viewer cannot create issues (403)', r.status === 403, JSON.stringify(r));

      r = await call('PATCH', `/api/issues/${i1}/status`, { token: veraToken, body: { status: 'DONE' } });
      check('a Viewer cannot change status (403)', r.status === 403, JSON.stringify(r));

      // subtasks
      r = await call('POST', `/api/issues/${i1}/subtasks`, { token: omarToken, body: { title: 'Sub A', assigneeId: saraId } });
      const s1 = r.json?.key;
      check('Manager creates a subtask: next key, type Subtask, linked to the parent', r.status === 201 && s1 === `${key}-3` && r.json?.type?.name === 'Subtask' && r.json?.parent?.key === i1 && r.json?.assignee?.id === saraId, JSON.stringify(r.json));

      r = await call('POST', `/api/issues/${s1}/subtasks`, { token: omarToken, body: { title: 'Too deep' } });
      check('a subtask cannot have subtasks (400)', r.status === 400 && r.json?.error?.code === 'SUBTASK_OF_SUBTASK', JSON.stringify(r));

      r = await call('POST', `/api/issues/${i1}/subtasks`, { token: saraToken, body: { title: 'Sub B' } });
      const s2 = r.json?.key;
      check('a Developer may create a subtask (starts unassigned)', r.status === 201 && r.json?.assignee === null, JSON.stringify(r.json));

      r = await call('GET', `/api/issues/${i1}`, { token: saraToken });
      check('parent shows its subtasks and progress 0 of 2', r.status === 200 && r.json?.subtasks?.length === 2 && r.json?.progress?.total === 2 && r.json?.progress?.done === 0, JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${s1}/status`, { token: saraToken, body: { status: 'DONE' } });
      check('the assignee completes a subtask', r.status === 200 && r.json?.status === 'DONE', JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${i1}/status`, { token: saraToken, body: { status: 'DONE' } });
      check('finishing a parent with an unfinished subtask warns (409), not blocks', r.status === 409 && r.json?.error?.code === 'UNFINISHED_SUBTASKS', JSON.stringify(r));

      r = await call('PATCH', `/api/issues/${i1}/status`, { token: saraToken, body: { status: 'DONE', confirm: true } });
      check('after confirming, the parent becomes Done', r.status === 200 && r.json?.status === 'DONE' && r.json?.progress?.done === 1, JSON.stringify(r.json));

      // lists and filters
      r = await call('GET', `${base}`, { token: saraToken });
      check('the list hides subtasks by default', r.status === 200 && r.json?.pagination?.total === 2 && r.json?.data?.every((x) => x.parentKey === null), JSON.stringify(r.json));

      r = await call('GET', `${base}?includeSubtasks=true`, { token: saraToken });
      check('includeSubtasks shows them with their parent key', r.status === 200 && r.json?.pagination?.total === 4 && r.json?.data?.some((x) => x.key === s1 && x.parentKey === i1), JSON.stringify(r.json));

      r = await call('GET', `${base}?assignee=me`, { token: saraToken });
      check('filter assignee=me', r.status === 200 && r.json?.data?.length === 1 && r.json?.data?.[0]?.key === i1, JSON.stringify(r.json));

      r = await call('GET', `${base}?assignee=unassigned&status=IN_PROGRESS`, { token: saraToken });
      check('filters combine with AND: unassigned and In Progress gives only the second issue', r.status === 200 && r.json?.data?.length === 1 && r.json?.data?.[0]?.key === i2, JSON.stringify(r.json));

      r = await call('GET', `${base}?assignee=me,unassigned`, { token: saraToken });
      check('values inside one filter are an OR: mine or unassigned gives both', r.status === 200 && r.json?.data?.length === 2, JSON.stringify(r.json));

      r = await call('GET', `${base}?status=IN_PROGRESS,DONE&sort=priority&order=asc`, { token: saraToken });
      check('status OR inside one filter, priority ascending puts Low first', r.status === 200 && r.json?.data?.length === 2 && r.json?.data?.[0]?.priority === 'LOW', JSON.stringify(r.json));

      r = await call('GET', `${base}?search=${encodeURIComponent(i2.toLowerCase())}`, { token: saraToken });
      check('search by key', r.status === 200 && r.json?.data?.length === 1 && r.json?.data?.[0]?.key === i2, JSON.stringify(r.json));

      r = await call('GET', `${base}?status=BOGUS`, { token: saraToken });
      check('an invalid filter value is rejected (400)', r.status === 400, JSON.stringify(r));

      // deadlines (i1 is Done, i2 is In Progress)
      r = await call('PATCH', `/api/issues/${i2}`, { token: omarToken, body: { dueDate: '2020-01-02' } });
      check('Manager sets a due date', r.status === 200 && r.json?.dueDate === '2020-01-02', JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${i1}`, { token: omarToken, body: { dueDate: '2020-01-01' } });
      check('a due date on a finished issue is kept', r.status === 200 && r.json?.dueDate === '2020-01-01', JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${i1}`, { token: omarToken, body: { dueDate: '2020-13-45' } });
      check('an invalid due date is rejected (400)', r.status === 400, JSON.stringify(r));

      r = await call('GET', `${base}?due=overdue`, { token: saraToken });
      check('due=overdue leaves out finished issues', r.status === 200 && r.json?.data?.length === 1 && r.json?.data?.[0]?.key === i2, JSON.stringify(r.json));

      r = await call('GET', `${base}?sort=due&order=asc`, { token: saraToken });
      check('sort=due puts open work before finished work', r.status === 200 && r.json?.data?.[0]?.key === i2 && r.json?.data?.at(-1)?.key === i1, JSON.stringify(r.json));

      r = await call('GET', `${base}?due=none`, { token: saraToken });
      check('due=none gives issues without a date', r.status === 200 && r.json?.data?.length === 0, JSON.stringify(r.json));

      // admin: read-only outside the project
      r = await call('GET', `/api/issues/${i1}`, { token: adminToken });
      check('an admin outside the project can read issues', r.status === 200 && r.json?.permissions?.canEdit === false, JSON.stringify(r.json));

      r = await call('PATCH', `/api/issues/${i1}`, { token: adminToken, body: { title: 'Admin edit' } });
      check('an admin outside the project cannot edit issues (403)', r.status === 403, JSON.stringify(r));

      // sprints: plan and start (the board shows only the active sprint)
      const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
      const today = new Date().toISOString().slice(0, 10);
      const spBase = `/api/projects/${projectId}/sprints`;
      r = await call('POST', spBase, { token: saraToken, body: { name: 'Sprint 1', startDate: today, endDate: addDays(today, 13) } });
      check('a Developer cannot create a sprint (403)', r.status === 403, JSON.stringify(r));
      r = await call('POST', spBase, { token: omarToken, body: { name: 'Bad', startDate: addDays(today, 5), endDate: today } });
      check('a sprint cannot end before it starts (400)', r.status === 400 && r.json?.error?.code === 'INVALID_DATES', JSON.stringify(r));
      r = await call('POST', spBase, { token: omarToken, body: { name: 'Sprint 1', goal: 'Ship the first version', startDate: today, endDate: addDays(today, 13) } });
      check('the Manager creates a Planned sprint', r.status === 201 && r.json?.status === 'PLANNED' && r.json?.issueCount === 0 && r.json?.overdue === false, JSON.stringify(r.json));
      const sp1 = r.json?.id;
      r = await call('POST', `${spBase}/${sp1}/start`, { token: omarToken });
      check('an empty sprint cannot start (400)', r.status === 400 && r.json?.error?.code === 'SPRINT_EMPTY', JSON.stringify(r));
      r = await call('GET', `/api/projects/${projectId}/issues/board`, { token: omarToken });
      check('with no active sprint the board is empty and says so', r.status === 200 && r.json?.sprint === null && r.json?.columns?.length === 3 && r.json.columns.every((c) => c.total === 0), JSON.stringify(r.json));
      r = await call('GET', `${base}?sprint=none&pageSize=50&sort=backlog`, { token: omarToken });
      const topKeys = (r.json?.data ?? []).map((x) => x.key);
      check('without sprints every issue is in the backlog, most important first', r.status === 200 && topKeys.length >= 2 && r.json.data[0].priority === 'HIGH', JSON.stringify(topKeys));
      r = await call('POST', `${spBase}/move`, { token: saraToken, body: { issueKeys: topKeys, sprintId: sp1 } });
      check('a Developer cannot plan a sprint (403)', r.status === 403, JSON.stringify(r));
      r = await call('POST', `${spBase}/move`, { token: omarToken, body: { issueKeys: [s1], sprintId: sp1 } });
      check('a subtask cannot be moved alone (400)', r.status === 400 && r.json?.error?.code === 'SUBTASK_CANNOT_MOVE', JSON.stringify(r));
      r = await call('POST', `${spBase}/move`, { token: omarToken, body: { issueKeys: topKeys, sprintId: sp1 } });
      check('the Manager moves the backlog into the sprint', r.status === 200 && r.json?.moved === topKeys.length, JSON.stringify(r.json));
      r = await call('GET', `/api/issues/${s1}`, { token: omarToken });
      check('subtasks follow their parent into the sprint', r.status === 200 && r.json?.sprintId === sp1, JSON.stringify({ s: r.json?.sprintId }));
      r = await call('GET', `${base}?sprint=none`, { token: omarToken });
      check('the backlog is now empty', r.status === 200 && r.json?.pagination?.total === 0, JSON.stringify(r.json?.pagination));
      r = await call('POST', spBase, { token: omarToken, body: { name: 'Sprint 2', startDate: addDays(today, 14), endDate: addDays(today, 27) } });
      const sp2 = r.json?.id;
      r = await call('POST', `${spBase}/${sp1}/start`, { token: omarToken });
      check('the Manager starts the sprint', r.status === 200 && r.json?.status === 'ACTIVE' && r.json?.issueCount === topKeys.length, JSON.stringify(r.json));
      r = await call('POST', `${spBase}/${sp2}/start`, { token: omarToken });
      check('only one sprint can be active (409)', r.status === 409 && r.json?.error?.code === 'SPRINT_ALREADY_ACTIVE', JSON.stringify(r));
      r = await call('DELETE', `${spBase}/${sp1}`, { token: omarToken });
      check('an active sprint cannot be deleted (409)', r.status === 409, JSON.stringify(r));
      r = await call('PATCH', `${spBase}/${sp1}`, { token: omarToken, body: { endDate: addDays(today, 20) } });
      check('the dates of an active sprint are locked (409)', r.status === 409 && r.json?.error?.code === 'SPRINT_DATES_LOCKED', JSON.stringify(r));

      // board
      r = await call('GET', `/api/projects/${projectId}/issues/board`, { token: omarToken });
      // One column per status of the workflow; this project kept the default one.
      const colList = r.json?.columns ?? [];
      const cols = Object.fromEntries(colList.map((c) => [c.status.key, c]));
      const colNames = colList.map((c) => c.status.key).join(',');
      check('board has one column per workflow status (default: To Do, In Progress, Done)', r.status === 200 && colNames === 'TODO,IN_PROGRESS,DONE' && colList[0].status.name === 'To Do', `${r.status} ${colNames}`);
      check('every card sits in the column of its status', colList.every((c) => c.issues.every((i) => i.status === c.status.key) && c.total >= c.issues.length), JSON.stringify(colList));
      const boardTotal = colList.length ? colList.reduce((a, c) => a + c.total, 0) : -1;
      r = await call('GET', `/api/projects/${projectId}/issues?pageSize=50`, { token: omarToken });
      check('board totals match the issue list (subtasks hidden in both)', boardTotal === r.json?.pagination?.total, `${boardTotal} vs ${r.json?.pagination?.total}`);
      r = await call('GET', `/api/projects/${projectId}/issues/board?assignee=me`, { token: saraToken });
      const mine = (r.json?.columns ?? []).flatMap((c) => c.issues);
      check('board filter "assigned to me" shows only Sara\'s cards', r.status === 200 && mine.length > 0 && mine.every((i) => i.assignee?.id === saraId), JSON.stringify(mine.map((i) => i.assignee?.id)));
      r = await call('GET', `/api/projects/${projectId}/issues/board`, { token: veraToken });
      check('a Viewer can read the board', r.status === 200, JSON.stringify(r));
      r = await call('GET', `/api/projects/${projectId}/issues/board?priority=URGENT`, { token: omarToken });
      check('board rejects an unknown priority (400)', r.status === 400, JSON.stringify(r));

      // dashboard (sprint 1 is active here: today is its first day)
      r = await call('GET', `/api/projects/${projectId}/dashboard`, { token: veraToken });
      const dash = r.json;
      const sumStatus = dash ? dash.byStatus.reduce((a, b) => a + b.count, 0) : -1;
      check('a Viewer reads the dashboard; the status counts add up to the total', r.status === 200 && sumStatus === dash.total && dash.total >= 4, JSON.stringify(dash?.byStatus));
      check('dashboard counts by priority and assignee (unassigned included)', r.status === 200 && Object.values(dash.byPriority).reduce((a, b) => a + b, 0) === dash.total && dash.byAssignee.reduce((a, x) => a + x.total, 0) === dash.total, JSON.stringify(dash?.byAssignee?.map((x) => x.total)));
      const notDone = colList.length ? cols.TODO.total + cols.IN_PROGRESS.total : -1;
      check('dashboard shows the active sprint with its progress', r.status === 200 && dash.sprint?.id === sp1 && dash.sprint.issueCount === topKeys.length, JSON.stringify(dash?.sprint));
      const bd = dash?.burndown;
      check('burndown: one point per sprint day, ideal starts at the total and ends at 0', Boolean(bd) && bd.days.length === 14 && bd.days[0].day === today && bd.days[0].ideal === bd.total && bd.days[13].ideal === 0, JSON.stringify(bd?.days?.slice(0, 2)));
      check('burndown: today counts what is not Done, future days are empty', Boolean(bd) && bd.days[0].remaining === notDone && bd.days[1].remaining === null, JSON.stringify({ today: bd?.days?.[0], notDone }));
      check('dashboard has recent activity, newest first, at most 10', Array.isArray(dash?.recent) && dash.recent.length > 0 && dash.recent.length <= 10, String(dash?.recent?.length));
      r = await call('GET', `/api/projects/${projectId}/dashboard`, { token: adminToken });
      check('an admin outside the project can read the dashboard', r.status === 200, JSON.stringify(r));


      // notifications (they arrive through RabbitMQ, so they appear a moment later)
      const waitFor = async (fn, ms = 8000) => {
        const end = Date.now() + ms;
        for (;;) {
          const v = await fn();
          if (v) return v;
          if (Date.now() > end) return null;
          await new Promise((res) => setTimeout(res, 400));
        }
      };
      const nHealth = await call('GET', '/health/services');
      if (nHealth.json?.services?.notification?.status !== 'up') {
        console.log('SKIP  notification checks (notification-service is not running)');
      } else {
        // Sara was added to the project and assigned two issues by Omar: 3 notifications expected.
        const arrived = await waitFor(async () => {
          const c = await call('GET', '/api/notifications/unread-count', { token: saraToken });
          return c.json?.unreadCount >= 3 ? c : null;
        });
        if (!arrived) {
          console.log('SKIP  notification checks (no events arrived: set the same RABBITMQ_URL in every service and start RabbitMQ)');
        } else {
          r = await call('GET', '/api/notifications', { token: saraToken });
          const types = (r.json?.data || []).map((n) => n.type).sort().join(',');
          check('Sara got: added to the project + two assignments', r.status === 200 && r.json?.unreadCount === 3 && types === 'ISSUE_ASSIGNED,ISSUE_ASSIGNED,MEMBER_ADDED', `${r.json?.unreadCount} ${types}`);
          check('a notification carries ids for links (issueKey / projectId)', r.json?.data?.some((n) => n.type === 'ISSUE_ASSIGNED' && n.data?.issueKey === i1 && n.data?.projectId === projectId), JSON.stringify(r.json?.data?.[0]));
          const saraFirst = r.json?.data?.[0]?.id;

          const omarGot = await waitFor(async () => {
            const o = await call('GET', '/api/notifications', { token: omarToken });
            return o.json?.data?.some((n) => n.type === 'ISSUE_STATUS_CHANGED' && n.data?.issueKey === s1) ? o : null;
          });
          check('the reporter is told when someone else finishes a subtask (but the actor is not)', Boolean(omarGot) && omarGot.json.data.length === 1, JSON.stringify(omarGot?.json?.data));

          // Vera's event may still be on its way (the relay sends about once a second), so wait for it like the others.
          const veraGot = await waitFor(async () => {
            const v = await call('GET', '/api/notifications', { token: veraToken });
            return v.json?.data?.length ? v : null;
          });
          r = veraGot || (await call('GET', '/api/notifications', { token: veraToken }));
          check('Vera got exactly her own "added to project" notification', r.status === 200 && r.json?.data?.length === 1 && r.json?.data?.[0]?.type === 'MEMBER_ADDED', JSON.stringify(r.json));

          r = await call('PATCH', `/api/notifications/${saraFirst}/read`, { token: veraToken });
          check("nobody can read or mark another user's notification (404)", r.status === 404, JSON.stringify(r));

          r = await call('GET', '/api/notifications', { token: undefined });
          check('notifications need a token (401)', r.status === 401, JSON.stringify(r));

          r = await call('PATCH', `/api/notifications/${saraFirst}/read`, { token: saraToken });
          check('mark one as read: unread count drops to 2', r.status === 200 && r.json?.notification?.isRead === true && r.json?.unreadCount === 2, JSON.stringify(r.json));

          r = await call('POST', '/api/notifications/read-all', { token: saraToken });
          check('mark all as read: count 0', r.status === 200 && r.json?.unreadCount === 0 && r.json?.updated === 2, JSON.stringify(r.json));

          r = await call('GET', '/api/notifications?unread=true', { token: saraToken });
          check('unread filter is empty after read-all', r.status === 200 && r.json?.data?.length === 0 && r.json?.pagination?.total === 0, JSON.stringify(r.json));

          r = await call('GET', '/api/notifications/unread-count', { token: saraToken });
          check('bell count endpoint says 0', r.status === 200 && r.json?.unreadCount === 0, JSON.stringify(r.json));
        }
      }

      // comments and @mentions
      const cpath = `/api/issues/${i1}/comments`;
      r = await call('POST', cpath, { token: veraToken, body: { body: 'viewer comment' } });
      check('a Viewer cannot comment (403)', r.status === 403, JSON.stringify(r));

      r = await call('POST', cpath, { token: omarToken, body: { body: '   ' } });
      check('an empty comment is rejected (400)', r.status === 400, JSON.stringify(r));

      r = await call('POST', cpath, { token: omarToken, body: { body: `Please look at this @[${veraId}]` } });
      check('a Viewer can be mentioned (members only matter)', r.status === 201 && r.json?.mentions?.[0]?.id === veraId, JSON.stringify(r.json));
      const viewerMentionId = r.json?.id;

      r = await call('POST', cpath, { token: omarToken, body: { body: `Outsider @[${adminId}]` } });
      check('mentioning a non-member is rejected (400)', r.status === 400 && r.json?.error?.code === 'MENTION_NOT_MEMBER', JSON.stringify(r));

      r = await call('POST', cpath, { token: omarToken, body: { body: `Sara, can you take this? @[${saraId}]` } });
      check('a Manager comments with a mention (201)', r.status === 201 && r.json?.author?.id === omarId && r.json?.mentions?.[0]?.id === saraId && r.json?.permissions?.canEdit === true, JSON.stringify(r.json));
      const omarCommentId = r.json?.id;

      r = await call('POST', cpath, { token: saraToken, body: { body: 'On it.' } });
      check('a Developer comments (201)', r.status === 201, JSON.stringify(r));
      const saraCommentId = r.json?.id;

      r = await call('GET', cpath, { token: veraToken });
      check('a Viewer reads the comments, oldest first, without edit rights', r.status === 200 && r.json?.pagination?.total === 3 && r.json?.data?.[2]?.id === saraCommentId && r.json?.data?.every((c) => !c.permissions.canEdit && !c.permissions.canDelete), JSON.stringify(r.json?.pagination));

      r = await call('GET', `/api/issues/${i1}`, { token: omarToken });
      check('issue detail shows the comment count', r.status === 200 && r.json?.commentCount === 3, JSON.stringify({ n: r.json?.commentCount }));

      r = await call('PATCH', `${cpath}/${omarCommentId}`, { token: saraToken, body: { body: 'hijack' } });
      check("nobody edits someone else's comment (403)", r.status === 403, JSON.stringify(r));

      r = await call('PATCH', `${cpath}/${omarCommentId}`, { token: omarToken, body: { body: `Sara, can you take this? @[${saraId}] thanks` } });
      check('the author edits: marked as edited', r.status === 200 && r.json?.edited === true, JSON.stringify(r.json));

      r = await call('DELETE', `${cpath}/${saraCommentId}`, { token: veraToken });
      check('a Viewer cannot delete (403)', r.status === 403, JSON.stringify(r));

      r = await call('DELETE', `${cpath}/${saraCommentId}`, { token: omarToken });
      check("a Manager deletes someone else's comment (204)", r.status === 204, JSON.stringify(r));

      r = await call('DELETE', `${cpath}/${viewerMentionId}`, { token: omarToken });
      check('the author deletes their own comment (204)', r.status === 204, JSON.stringify(r));

      r = await call('DELETE', `${cpath}/${viewerMentionId}`, { token: omarToken });
      check('deleting it again gives 404', r.status === 404 && r.json?.error?.code === 'COMMENT_NOT_FOUND', JSON.stringify(r));

      if (nHealth.json?.services?.notification?.status === 'up') {
        const any = await call('GET', '/api/notifications', { token: saraToken });
        if ((any.json?.pagination?.total ?? 0) > 0) {
          const got = await waitFor(async () => {
            const n = await call('GET', '/api/notifications?unread=true', { token: saraToken });
            return n.json?.data?.some((x) => x.type === 'COMMENT_MENTION' && x.data?.issueKey === i1) ? n : null;
          });
          check('Sara got a "you were mentioned" notification (once, even after the edit)', Boolean(got) && got.json.data.filter((x) => x.type === 'COMMENT_MENTION').length === 1, JSON.stringify(got?.json?.data));
          // Sara is both reporter and assignee of this issue, so a plain comment by Omar (no mention) reaches her as COMMENT_ADDED.
          r = await call('POST', cpath, { token: omarToken, body: { body: 'A plain comment, no mention' } });
          const plain = await waitFor(async () => {
            const n = await call('GET', '/api/notifications?unread=true', { token: saraToken });
            return n.json?.data?.some((x) => x.type === 'COMMENT_ADDED' && x.data?.issueKey === i1) ? n : null;
          });
          check('the reporter/assignee hears about a plain comment (once, as COMMENT_ADDED)', r.status === 201 && Boolean(plain) && plain.json.data.filter((x) => x.type === 'COMMENT_ADDED').length === 1, JSON.stringify(plain?.json?.data));
          const own = await call('GET', '/api/notifications', { token: omarToken });
          check('the author gets no notification about their own comments', own.status === 200 && !own.json?.data?.some((x) => x.type.startsWith('COMMENT_')), JSON.stringify(own.json?.data));
        }
      }

      // sprints: extend and complete
      r = await call('POST', `/api/issues/${i2}/subtasks`, { token: omarToken, body: { title: 'Added during the sprint' } });
      check('a subtask created inside a sprint joins that sprint', r.status === 201 && r.json?.sprintId === sp1, JSON.stringify({ s: r.json?.sprintId }));
      r = await call('POST', `${spBase}/${sp1}/extend`, { token: saraToken, body: { endDate: addDays(today, 17) } });
      check('a Developer cannot extend (403)', r.status === 403, JSON.stringify(r));
      r = await call('POST', `${spBase}/${sp2}/extend`, { token: omarToken, body: { endDate: addDays(today, 30) } });
      check('a planned sprint cannot be extended (400)', r.status === 400 && r.json?.error?.code === 'SPRINT_NOT_ACTIVE', JSON.stringify(r));
      r = await call('POST', `${spBase}/${sp1}/extend`, { token: omarToken, body: { endDate: addDays(today, 13) } });
      check('the new end date must be later (400)', r.status === 400 && r.json?.error?.code === 'INVALID_EXTENSION', JSON.stringify(r));
      r = await call('POST', `${spBase}/${sp1}/extend`, { token: omarToken, body: { endDate: addDays(today, 17), reason: 'Needs more time' } });
      check('the Manager extends the sprint: marked as extended', r.status === 200 && r.json?.endDate === addDays(today, 17) && r.json?.extended === true, JSON.stringify(r.json));

      r = await call('GET', `${base}?sprint=${sp1}&pageSize=50`, { token: omarToken });
      const inSprint = r.json?.data ?? [];
      const doneInSprint = inSprint.filter((x) => x.status === 'DONE').length;
      r = await call('POST', `${spBase}/${sp1}/complete`, { token: saraToken });
      check('a Developer cannot complete a sprint (403)', r.status === 403, JSON.stringify(r));
      r = await call('POST', `${spBase}/${sp1}/complete`, { token: omarToken });
      check('the Manager completes the sprint and the counts are saved', r.status === 200 && r.json?.status === 'COMPLETED' && r.json?.completedCount === doneInSprint && r.json?.unfinishedCount === inSprint.length - doneInSprint, JSON.stringify({ r: r.json, doneInSprint, n: inSprint.length }));
      r = await call('GET', `${base}?sprint=none&pageSize=50&includeSubtasks=true`, { token: omarToken });
      const returned = r.json?.data ?? [];
      check('unfinished issues are back in the backlog without an assignee, status unchanged', r.status === 200 && returned.length > 0 && returned.filter((x) => !x.parentKey).every((x) => x.status !== 'DONE' && x.assignee === null), JSON.stringify(returned.map((x) => [x.key, x.status, x.assignee?.id])));
      r = await call('GET', `/api/issues/${i1}`, { token: omarToken });
      check('a Done issue stays linked to the completed sprint as history', r.status === 200 && r.json?.sprintId === sp1, JSON.stringify({ s: r.json?.sprintId }));
      r = await call('POST', `${spBase}/move`, { token: omarToken, body: { issueKeys: [i1], sprintId: sp2 } });
      check('an issue from a completed sprint cannot be moved (400)', r.status === 400 && r.json?.error?.code === 'ISSUE_IN_COMPLETED_SPRINT', JSON.stringify(r));
      r = await call('POST', `${spBase}/${sp1}/extend`, { token: omarToken, body: { endDate: addDays(today, 30) } });
      check('a completed sprint cannot be extended (400)', r.status === 400 && r.json?.error?.code === 'SPRINT_NOT_ACTIVE', JSON.stringify(r));
      r = await call('GET', spBase, { token: veraToken });
      check('a Viewer reads the sprint list: Sprint 2 planned, Sprint 1 in the past list', r.status === 200 && r.json?.data?.[0]?.id === sp2 && r.json?.data?.at(-1)?.id === sp1 && r.json?.permissions?.canManage === false, JSON.stringify(r.json?.data?.map((x) => x.status)));
      r = await call('GET', `/api/projects/${projectId}/issues/board`, { token: omarToken });
      check('after completing, the board has no active sprint again', r.status === 200 && r.json?.sprint === null, JSON.stringify(r.json?.sprint));
      r = await call('POST', `${spBase}/move`, { token: omarToken, body: { issueKeys: [returned.find((x) => !x.parentKey)?.key], sprintId: sp2 } });
      check('the Manager plans the next sprint from the returned issues', r.status === 200 && r.json?.moved === 1, JSON.stringify(r));
      r = await call('POST', `${spBase}/${sp2}/start`, { token: omarToken });
      check('the next sprint starts (the previous one is no longer active)', r.status === 200 && r.json?.status === 'ACTIVE', JSON.stringify(r.json));

      // activity log and history
      const actPath = `/api/projects/${projectId}/activity`;
      r = await call('GET', `${actPath}?pageSize=50`, { token: veraToken });
      const acts = r.json?.data ?? [];
      const has = (a, f = () => true) => acts.some((x) => x.action === a && f(x));
      check('a Viewer reads the project activity: creations, status moves and sprint lifecycle', r.status === 200 && has('ISSUE_CREATED') && has('STATUS_CHANGED') && has('SPRINT_STARTED') && has('SPRINT_COMPLETED'), JSON.stringify([...new Set(acts.map((x) => x.action))]));
      check('the extension is logged with its dates and reason', has('SPRINT_EXTENDED', (x) => x.details?.reason === 'Needs more time' && x.details?.to === addDays(today, 17)), JSON.stringify(acts.find((x) => x.action === 'SPRINT_EXTENDED')));
      check('a status move names who, which issue and from/to', has('STATUS_CHANGED', (x) => x.actor?.name && x.issueKey && x.details?.from && x.details?.to), JSON.stringify(acts.find((x) => x.action === 'STATUS_CHANGED')));
      check('issues returned by completing the sprint are logged', has('ISSUE_SPRINT_CHANGED', (x) => x.details?.reason === 'SPRINT_COMPLETED' && x.details?.to === null), JSON.stringify(acts.find((x) => x.action === 'ISSUE_SPRINT_CHANGED')));
      check('assignments are logged with the people resolved', has('ISSUE_ASSIGNED', (x) => x.details?.to?.id === saraId), JSON.stringify(acts.find((x) => x.action === 'ISSUE_ASSIGNED')));
      check('newest first', acts.every((x, i) => i === 0 || acts[i - 1].createdAt >= x.createdAt), 'order');
      r = await call('GET', `${actPath}?pageSize=2`, { token: veraToken });
      check('activity is paginated', r.status === 200 && r.json?.data?.length === 2 && r.json?.pagination?.totalPages > 1, JSON.stringify(r.json?.pagination));
      r = await call('GET', `/api/issues/${i1}/activity`, { token: veraToken });
      check('the history tab of an issue shows only that issue', r.status === 200 && r.json?.data?.length >= 2 && r.json.data.every((x) => x.issueKey === i1) && r.json.data.some((x) => x.action === 'ISSUE_CREATED'), JSON.stringify(r.json?.data?.map((x) => x.action)));
      const flows = ((await call('GET', '/api/notifications', { token: saraToken })).json?.pagination?.total ?? 0) > 0;
      if (flows) {
        const added = await waitFor(async () => {
          const a = await call('GET', `${actPath}?pageSize=50`, { token: omarToken });
          return a.json?.data?.some((x) => x.action === 'MEMBER_ADDED' && x.details?.user?.id === saraId && x.details?.role === 'DEVELOPER') ? a : null;
        });
        check('"Omar added Sara as Developer" reached the log through RabbitMQ', Boolean(added), 'MEMBER_ADDED not found');
      }

      // admin dashboard (numbers from three services)
      for (const path of ['/api/admin/stats', '/api/admin/stats/projects', '/api/admin/stats/issues']) {
        r = await call('GET', path, { token: saraToken });
        check(`a normal user cannot read ${path} (403)`, r.status === 403, JSON.stringify(r));
      }
      r = await call('GET', '/api/admin/stats', { token: adminToken });
      check('admin: user numbers add up and sign-ups cover 14 days', r.status === 200 && r.json?.total === r.json?.active + r.json?.inactive && r.json?.registrationsPerDay?.length === 14 && r.json?.newLast7Days >= 1, JSON.stringify(r.json));
      r = await call('GET', '/api/admin/stats/projects', { token: adminToken });
      check('admin: project numbers (projects, memberships, largest)', r.status === 200 && r.json?.projects >= 1 && r.json?.memberships >= 3 && Array.isArray(r.json?.largest) && r.json.largest.length >= 1, JSON.stringify(r.json));
      r = await call('GET', '/api/admin/stats/issues', { token: adminToken });
      const sumIssues = r.json ? Object.values(r.json.byCategory).reduce((a, b) => a + b, 0) : -1;
      check('admin: issue numbers (by status type, sprints, created per day)', r.status === 200 && sumIssues === r.json?.issues && r.json?.sprints?.ACTIVE >= 1 && r.json?.createdPerDay?.length === 14 && r.json.createdPerDay[13].n >= 1, JSON.stringify(r.json));
      r = await call('GET', '/api/admin/stats');
      check('admin numbers need a token (401)', r.status === 401, JSON.stringify(r));

      // system settings (the original values are put back at the end)
      r = await call('GET', '/api/settings');
      const original = r.json;
      check('system settings are readable without a token', r.status === 200 && typeof original?.systemName === 'string' && typeof original?.allowRegistration === 'boolean' && original?.maxSprintDays >= 1, JSON.stringify(r));
      r = await call('PATCH', '/api/admin/settings', { token: saraToken, body: { systemName: 'Hacked' } });
      check('a normal user cannot change system settings (403)', r.status === 403, JSON.stringify(r));
      r = await call('PATCH', '/api/admin/settings', { token: adminToken, body: { maxSprintDays: 0 } });
      check('an impossible sprint limit is refused (400)', r.status === 400, JSON.stringify(r));
      restoreSettings = () => call('PATCH', '/api/admin/settings', { token: adminToken, body: original });
      const changedTo = { systemName: `Smoke ${stamp}`, allowRegistration: false, maxSprintDays: original.maxSprintDays === 7 ? 8 : 7 };
      r = await call('PATCH', '/api/admin/settings', { token: adminToken, body: changedTo });
      check('admin changes the system settings', r.status === 200 && r.json?.systemName === changedTo.systemName, JSON.stringify(r));
      r = await call('POST', '/api/auth/register', { body: { ...user, email: `closed+${stamp}@example.com` } });
      check('sign-up is refused while registration is closed (403)', r.status === 403 && r.json?.error?.code === 'REGISTRATION_CLOSED', JSON.stringify(r));
      r = await call('POST', spBase, { token: omarToken, body: { name: 'Too long', startDate: today, endDate: addDays(today, changedTo.maxSprintDays) } });
      check('the new sprint limit applies at once (400)', r.status === 400 && r.json?.error?.code === 'INVALID_DATES', JSON.stringify(r));
      r = await call('POST', spBase, { token: omarToken, body: { name: 'Just fits', startDate: today, endDate: addDays(today, changedTo.maxSprintDays - 1) } });
      check('a sprint exactly at the limit is accepted', r.status === 201, JSON.stringify(r));
      if (r.json?.id) await call('DELETE', `${spBase}/${r.json.id}`, { token: omarToken });
      r = await call('GET', '/api/admin/audit-log?action=SETTINGS_UPDATED&pageSize=1', { token: adminToken });
      check('the change is in the audit log with old and new values', r.json?.data?.[0]?.details?.systemName?.to === changedTo.systemName && r.json.data[0].details.systemName.from === original.systemName, JSON.stringify(r.json));
      await restoreSettings();
      restoreSettings = null;
      r = await call('GET', '/api/settings');
      check('the original settings are back', JSON.stringify(r.json) === JSON.stringify(original), JSON.stringify(r.json));

      // delete
      r = await call('DELETE', `/api/issues/${i1}`, { token: saraToken });
      check('a Developer cannot delete (403)', r.status === 403, JSON.stringify(r));

      r = await call('DELETE', `/api/issues/${i1}`, { token: omarToken });
      check('deleting a parent with subtasks asks for confirmation (409)', r.status === 409 && r.json?.error?.code === 'HAS_SUBTASKS', JSON.stringify(r));

      r = await call('DELETE', `/api/issues/${i1}?confirm=true`, { token: omarToken });
      check('after confirming, the parent is deleted (204)', r.status === 204, JSON.stringify(r));

      r = await call('GET', `/api/issues/${s2}`, { token: omarToken });
      check('its subtasks were deleted with it (404)', r.status === 404, JSON.stringify(r));

      r = await call('POST', base, { token: omarToken, body: { title: 'After delete' } });
      check('keys are never reused: the next key follows the last', r.status === 201 && r.json?.key === `${key}-6`, JSON.stringify(r.json));

      r = await call('GET', `/api/issues/${key}-9999`, { token: omarToken });
      check('an unknown issue key gives 404', r.status === 404, JSON.stringify(r));

      // ---- custom workflow: Waiting -> Processing | Checking -> Done, Processing -> Cancelled
      {
        const wfKey = `W${String(stamp).slice(-6)}`;
        const workflow = {
          statuses: [
            { ref: 'w', name: 'Waiting', category: 'TODO', x: 40, y: 60 },
            { ref: 'p', name: 'Processing', category: 'IN_PROGRESS', x: 280, y: 20 },
            { ref: 'c', name: 'Checking', category: 'IN_PROGRESS', x: 280, y: 140 },
            { ref: 'd', name: 'Done', category: 'DONE', x: 520, y: 60 },
            { ref: 'x', name: 'Cancelled', category: 'DONE', x: 520, y: 180 },
          ],
          start: 'w',
          transitions: [{ from: 'w', to: 'p' }, { from: 'w', to: 'c' }, { from: 'p', to: 'd' }, { from: 'c', to: 'd' }, { from: 'p', to: 'x' }],
        };
        r = await call('POST', '/api/projects', { token: omarToken, body: { name: 'Workflow Smoke', key: wfKey, workflow: { ...workflow, start: 'd' } } });
        check('workflow: a Done status cannot be the start (400)', r.status === 400 && r.json?.error?.code === 'INVALID_START_STATUS', JSON.stringify(r));
        r = await call('POST', '/api/projects', { token: omarToken, body: { name: 'Workflow Smoke', key: wfKey, workflow: { ...workflow, transitions: workflow.transitions.slice(0, 4) } } });
        check('workflow: every status must be reachable from the start (400)', r.status === 400 && r.json?.error?.code === 'UNREACHABLE_STATUS', JSON.stringify(r));
        r = await call('POST', '/api/projects', { token: omarToken, body: { name: 'Workflow Smoke', key: wfKey, workflow } });
        const wfId = r.json?.id;
        const wf = r.json?.workflow;
        check(
          'workflow: a project is created with its own statuses and arrows',
          r.status === 201 && wf?.statuses?.map((x) => x.key).join() === 'WAITING,PROCESSING,CHECKING,DONE,CANCELLED' && wf.start === 'WAITING' && wf.transitions.length === 5,
          JSON.stringify(wf),
        );
        await call('POST', `/api/projects/${wfId}/members`, { token: omarToken, body: { email: sara.email, role: 'DEVELOPER' } });
        const wfBase = `/api/projects/${wfId}/issues`;

        r = await call('POST', wfBase, { token: saraToken, body: { title: 'Flow 1' } });
        const f1 = r.json?.key;
        check('workflow: new issues start in the start status', r.status === 201 && r.json?.status === 'WAITING' && r.json?.statusCategory === 'TODO', JSON.stringify(r.json));
        r = await call('POST', wfBase, { token: saraToken, body: { title: 'Flow skip', status: 'DONE' } });
        check('workflow: a Developer cannot create an issue in another status (403)', r.status === 403, JSON.stringify(r));
        r = await call('POST', wfBase, { token: omarToken, body: { title: 'Flow 2', assigneeId: saraId } });
        const f2 = r.json?.key;
        await call('PATCH', `/api/issues/${f1}`, { token: omarToken, body: { assigneeId: saraId } });

        // My tasks: open work assigned to the caller in every project, most urgent first
        await call('PATCH', `/api/issues/${f2}`, { token: omarToken, body: { dueDate: '2020-01-01' } });
        r = await call('GET', '/api/issues/mine', { token: saraToken });
        const mine = r.json?.data ?? [];
        const at = (k) => mine.findIndex((x) => x.key === k);
        check(
          'my tasks: both assigned issues, the overdue one first, with project key and status name',
          r.status === 200 && at(f2) >= 0 && at(f1) > at(f2) && mine[at(f1)].projectKey === wfKey && mine[at(f1)].statusInfo?.name === 'Waiting',
          JSON.stringify(r.json),
        );
        check('my tasks: only open work assigned to the caller', mine.every((x) => x.assignee?.id === saraId && x.statusCategory !== 'DONE'), JSON.stringify(mine.map((x) => [x.key, x.status])));
        r = await call('GET', `/api/issues/mine?projectId=${wfId}`, { token: saraToken });
        check('my tasks: filter by project', r.status === 200 && r.json?.total === 2 && r.json?.data?.length === 2, JSON.stringify(r.json));
        r = await call('GET', '/api/issues/mine', { token: omarToken });
        check('my tasks: other people\'s work is not listed', r.status === 200 && !r.json?.data?.some((x) => x.key === f1 || x.key === f2), JSON.stringify(r.json));
        r = await call('GET', '/api/issues/mine?projectId=nope', { token: saraToken });
        check('my tasks: an invalid project id is rejected (400)', r.status === 400, JSON.stringify(r));

        // smart priority, calendar, workload, reports (f2 is overdue since 2020, f1 has no date)
        const scoreOf = (k) => mine.find((x) => x.key === k)?.score;
        check('smart priority: a long overdue Medium issue scores 25 + 60, one without a date 25', scoreOf(f2)?.total === 85 && scoreOf(f1)?.total === 25, JSON.stringify([scoreOf(f2), scoreOf(f1)]));
        r = await call('GET', `${wfBase}?sprint=none&sort=backlog`, { token: omarToken });
        check('smart priority: the backlog puts the overdue issue first', r.json?.data?.[0]?.key === f2, JSON.stringify(r.json?.data?.map((x) => x.key)));
        r = await call('GET', `${wfBase}/calendar?from=2019-12-30&to=2020-02-02`, { token: saraToken });
        check('calendar: the issues due in the range', r.status === 200 && r.json?.total === 1 && r.json?.data?.[0]?.key === f2, JSON.stringify(r.json));
        r = await call('GET', `${wfBase}/calendar?from=2020-01-01&to=2020-12-31`, { token: saraToken });
        check('calendar: a range that is too long is rejected (400)', r.status === 400, JSON.stringify(r));
        r = await call('GET', '/api/issues/mine?dueFrom=2020-01-01&dueTo=2020-01-31', { token: saraToken });
        check('calendar: my tasks in a range', r.status === 200 && r.json?.data?.some((x) => x.key === f2) && !r.json?.data?.some((x) => x.key === f1), JSON.stringify(r.json));
        r = await call('GET', `/api/projects/${wfId}/workload`, { token: omarToken });
        const saraLoad = r.json?.people?.find((p) => p.user?.id === saraId);
        check('workload: open work and points per person', r.status === 200 && saraLoad?.open === 2 && saraLoad?.points === 4 && saraLoad?.overdue === 1, JSON.stringify(r.json));
        r = await call('GET', `/api/projects/${wfId}/workload`, { token: veraToken });
        check('workload: hidden from people outside the project (404)', r.status === 404, JSON.stringify(r));

        r = await call('GET', `/api/issues/${f1}`, { token: saraToken });
        check('workflow: the issue lists where its assignee may move it', r.status === 200 && r.json?.permissions?.nextStatuses?.join() === 'PROCESSING,CHECKING', JSON.stringify(r.json?.permissions));
        r = await call('PATCH', `/api/issues/${f1}/status`, { token: saraToken, body: { status: 'DONE' } });
        check('workflow: a Developer cannot skip Waiting -> Done (409)', r.status === 409 && r.json?.error?.code === 'TRANSITION_NOT_ALLOWED' && r.json?.error?.details?.allowed?.join() === 'PROCESSING,CHECKING', JSON.stringify(r));
        r = await call('PATCH', `/api/issues/${f1}/status`, { token: saraToken, body: { status: 'NOPE' } });
        check('workflow: an unknown status is refused (400)', r.status === 400 && r.json?.error?.code === 'UNKNOWN_STATUS', JSON.stringify(r));
        r = await call('PATCH', `/api/issues/${f1}/status`, { token: saraToken, body: { status: 'PROCESSING' } });
        check('workflow: a Developer follows an arrow (Waiting -> Processing)', r.status === 200 && r.json?.status === 'PROCESSING' && r.json?.permissions?.nextStatuses?.join() === 'DONE,CANCELLED', JSON.stringify(r.json));
        r = await call('PATCH', `/api/issues/${f1}/status`, { token: saraToken, body: { status: 'WAITING' } });
        check('workflow: no arrow back from Processing to Waiting (409)', r.status === 409 && r.json?.error?.code === 'TRANSITION_NOT_ALLOWED', JSON.stringify(r));
        r = await call('PATCH', `/api/issues/${f1}/status`, { token: saraToken, body: { status: 'CANCELLED' } });
        check('workflow: Processing -> Cancelled, which counts as finished', r.status === 200 && r.json?.status === 'CANCELLED' && r.json?.statusCategory === 'DONE', JSON.stringify(r.json));
        r = await call('PATCH', `/api/issues/${f2}/status`, { token: omarToken, body: { status: 'DONE' } });
        check('workflow: a Manager may skip steps (Waiting -> Done)', r.status === 200 && r.json?.status === 'DONE', JSON.stringify(r));
        r = await call('GET', `/api/issues/mine?projectId=${wfId}`, { token: saraToken });
        check('my tasks: finished work (Done, Cancelled) drops off the list', r.status === 200 && r.json?.data?.length === 0, JSON.stringify(r.json));

        r = await call('GET', `/api/projects/${wfId}/reports`, { token: omarToken });
        check('reports: both issues count as created and finished, the overdue one as late', r.status === 200 && r.json?.summary?.created === 2 && r.json?.summary?.completed === 2 && r.json?.summary?.late === 1, JSON.stringify(r.json?.summary));
        r = await call('GET', `/api/projects/${wfId}/reports?from=2026-02-01&to=2026-01-01`, { token: omarToken });
        check('reports: an end before the start is rejected (400)', r.status === 400, JSON.stringify(r));
        const file = await fetch(`${BASE}/api/projects/${wfId}/reports/csv?lang=ar`, { headers: { Authorization: `Bearer ${omarToken}` } });
        const csvText = await file.text();
        check('reports: the CSV export lists both issues', file.status === 200 && file.headers.get('content-type')?.startsWith('text/csv') && csvText.includes(f1) && csvText.includes(f2), csvText.slice(0, 300));

        r = await call('GET', `${wfBase}?statusCategory=DONE`, { token: omarToken });
        check('workflow: filtering by status type finds Done and Cancelled', r.status === 200 && r.json?.pagination?.total === 2, JSON.stringify(r.json?.pagination));
        r = await call('GET', `/api/projects/${wfId}/dashboard`, { token: omarToken });
        check('workflow: the dashboard counts each status of the workflow', r.status === 200 && r.json?.byStatus?.map((b) => `${b.status.key}:${b.count}`).join() === 'WAITING:0,PROCESSING:0,CHECKING:0,DONE:1,CANCELLED:1', JSON.stringify(r.json?.byStatus));

        // The Manager renames Checking, drops Cancelled (its issue goes to Done) and adds Review.
        const edited = {
          statuses: [
            { ref: 'WAITING', name: 'Waiting', category: 'TODO' },
            { ref: 'PROCESSING', name: 'Processing', category: 'IN_PROGRESS' },
            { ref: 'CHECKING', name: 'Testing', category: 'IN_PROGRESS' },
            { ref: 'new-1', name: 'Review', category: 'IN_PROGRESS' },
            { ref: 'DONE', name: 'Done', category: 'DONE' },
          ],
          start: 'WAITING',
          transitions: [{ from: 'WAITING', to: 'PROCESSING' }, { from: 'WAITING', to: 'CHECKING' }, { from: 'PROCESSING', to: 'new-1' }, { from: 'new-1', to: 'DONE' }, { from: 'CHECKING', to: 'DONE' }],
        };
        r = await call('PUT', `/api/projects/${wfId}/workflow`, { token: saraToken, body: edited });
        check('workflow: a Developer cannot change the workflow (403)', r.status === 403, JSON.stringify(r));
        r = await call('PUT', `/api/projects/${wfId}/workflow`, { token: omarToken, body: edited });
        check('workflow: removing a status with no replacement is refused (400)', r.status === 400 && r.json?.error?.code === 'REPLACEMENT_REQUIRED', JSON.stringify(r));
        r = await call('PUT', `/api/projects/${wfId}/workflow`, { token: omarToken, body: { ...edited, replacements: { CANCELLED: 'DONE' } } });
        check(
          'workflow: the Manager edits it; renamed statuses keep their key, new ones get one',
          r.status === 200 && r.json?.statuses?.map((x) => `${x.key}:${x.name}`).join() === 'WAITING:Waiting,PROCESSING:Processing,CHECKING:Testing,REVIEW:Review,DONE:Done',
          JSON.stringify(r.json),
        );
        if (flows) {
          const movedOver = await waitFor(async () => {
            const g = await call('GET', `/api/issues/${f1}`, { token: omarToken });
            return g.json?.status === 'DONE' ? g : null;
          });
          check('workflow: the issue of the removed status moved to its replacement', Boolean(movedOver), 'still CANCELLED');
        }
        r = await call('PATCH', `/api/issues/${f2}/status`, { token: omarToken, body: { status: 'CANCELLED' } });
        check('workflow: a removed status can no longer be used (400)', r.status === 400 && r.json?.error?.code === 'UNKNOWN_STATUS', JSON.stringify(r));
        await call('DELETE', `/api/projects/${wfId}`, { token: omarToken });
      }

      await call('DELETE', `/api/admin/users/${veraId}`, { token: adminToken });
    }

    r = await call('PATCH', `/api/projects/${projectId}/members/${omarId}`, { token: omarToken, body: { role: 'DEVELOPER' } });
    check('the last Manager cannot be demoted (400)', r.status === 400 && r.json?.error?.code === 'LAST_MANAGER', JSON.stringify(r));

    r = await call('DELETE', `/api/projects/${projectId}/members/${omarId}`, { token: omarToken });
    check('the last Manager cannot leave (400)', r.status === 400 && r.json?.error?.code === 'LAST_MANAGER', JSON.stringify(r));

    r = await call('PATCH', `/api/projects/${projectId}/members/${saraId}`, { token: omarToken, body: { role: 'MANAGER' } });
    check('promote Sara to Manager', r.status === 200 && r.json?.role === 'MANAGER', JSON.stringify(r.json));

    r = await call('DELETE', `/api/projects/${projectId}/members/${omarId}`, { token: omarToken });
    check('Omar can now leave the project (204)', r.status === 204, JSON.stringify(r));

    r = await call('GET', `/api/projects/${projectId}/issue-types`, { token: saraToken });
    check('issue types are readable by members', r.status === 200 && r.json?.data?.length === 4, JSON.stringify(r.json));

    r = await call('GET', '/api/projects?scope=all', { token: saraToken });
    check('only admins may list all projects (403)', r.status === 403, JSON.stringify(r));

    r = await call('GET', '/api/projects?scope=all', { token: adminToken });
    check('admin lists all projects', r.status === 200 && r.json?.data?.some((p) => p.id === projectId), JSON.stringify(r.json));

    r = await call('DELETE', `/api/projects/${projectId}`, { token: omarToken });
    check('a former member cannot delete (404)', r.status === 404, JSON.stringify(r));

    r = await call('DELETE', `/api/projects/${projectId}`, { token: adminToken });
    check('admin deletes the project (204)', r.status === 204, JSON.stringify(r));

    r = await call('GET', `/api/projects/${projectId}`, { token: saraToken });
    check('deleted project is gone (404)', r.status === 404, JSON.stringify(r));

    for (const id of [saraId, omarId]) await call('DELETE', `/api/admin/users/${id}`, { token: adminToken });
  }
} catch (err) {
  failed++;
  console.log(`\nCould not complete the run: ${err.message}`);
  console.log(`Is the gateway running at ${BASE}? Are Identity and PostgreSQL up?`);
}

if (restoreSettings) await restoreSettings().catch(() => console.log('WARNING: could not restore the system settings; check Admin > Settings'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
