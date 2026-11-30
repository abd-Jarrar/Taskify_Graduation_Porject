// End-to-end smoke test through the API Gateway.
//   node scripts/smoke-test.mjs
//   GATEWAY_URL=http://localhost:4000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/smoke-test.mjs
// Needs Node 20+ (built-in fetch). Creates one throw-away user per run and deletes it at the end.
// Registration is rate limited (REGISTER_RATE_LIMIT_PER_HOUR in the Identity Service, default 10 per IP),
// and this script registers up to 4 times per run: raise that value (for example to 100) in development if you run it often.
const BASE = process.env.GATEWAY_URL || 'http://localhost:4000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@example.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin12345';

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
  check('reusing an old refresh token is rejected', r.status === 401, JSON.stringify(r));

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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
