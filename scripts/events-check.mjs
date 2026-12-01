// Checks the events that the main smoke test does not cover (needs RabbitMQ running and RABBITMQ_URL set in every service):
//   1. removing a member unassigns their open issues (Project -> RabbitMQ -> Issue Service)
// (project.deleted cannot be proven through the API: once the project is gone its issues answer 404 either way.)
//   node scripts/events-check.mjs
const BASE = process.env.GATEWAY_URL || 'http://localhost:4000';
let failed = 0;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: res.status, json };
}
const check = (name, ok, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `   -> ${info}`}`);
};
async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return null;
    await new Promise((r) => setTimeout(r, 400));
  }
}

const stamp = Date.now();
const mk = async (name) => {
  const u = { name, email: `events.${name.toLowerCase()}+${stamp}@example.com`, password: 'Passw0rd123' };
  const r = await call('POST', '/api/auth/register', { body: u });
  return { ...u, token: r.json?.tokens?.accessToken, id: r.json?.user?.id };
};

try {
  const boss = await mk('Boss');
  const dev = await mk('Dev');
  check('two users registered', Boolean(boss.token && dev.token), 'registration failed (rate limit? raise REGISTER_RATE_LIMIT_PER_HOUR)');

  let r = await call('POST', '/api/projects', { token: boss.token, body: { name: 'Events Check', key: `E${String(stamp).slice(-6)}` } });
  const projectId = r.json?.id;
  check('project created', r.status === 201 && projectId, JSON.stringify(r));

  r = await call('POST', `/api/projects/${projectId}/members`, { token: boss.token, body: { email: dev.email, role: 'DEVELOPER' } });
  check('Dev added as Developer', r.status === 201, JSON.stringify(r));

  r = await call('POST', `/api/projects/${projectId}/issues`, { token: boss.token, body: { title: 'Assigned to Dev', assigneeId: dev.id } });
  const issueKey = r.json?.key;
  check('issue created and assigned to Dev', r.status === 201 && r.json?.assignee?.id === dev.id, JSON.stringify(r.json));

  r = await call('DELETE', `/api/projects/${projectId}/members/${dev.id}`, { token: boss.token });
  check('Dev removed from the project (204)', r.status === 204, JSON.stringify(r));

  const unassigned = await waitFor(async () => {
    const x = await call('GET', `/api/issues/${issueKey}`, { token: boss.token });
    return x.json?.assignee === null ? x : null;
  });
  check('member.removed event: the issue became unassigned within 8 seconds', Boolean(unassigned), 'still assigned: is RABBITMQ_URL set in project-service and issue-service, and were they restarted?');

  r = await call('DELETE', `/api/projects/${projectId}`, { token: boss.token });
  check('project deleted (204)', r.status === 204, JSON.stringify(r));
} catch (err) {
  failed++;
  console.log(`Could not complete the run: ${err.message}`);
}
console.log(failed ? `\n${failed} failed` : '\nAll event checks passed');
process.exit(failed ? 1 : 0);
