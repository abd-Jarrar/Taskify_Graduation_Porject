import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafePath, matchRoute } from '../src/routes/table.js';
import { setIdentityHeaders, stripSpoofableHeaders } from '../src/utils/headers.js';

test('auth: only the four public endpoints are public', () => {
  for (const p of ['/auth/register', '/auth/login', '/auth/refresh', '/auth/logout']) {
    const r = matchRoute(p);
    assert.equal(r.service, 'identity');
    assert.equal(r.public, true);
  }
  assert.equal(matchRoute('/auth/anything-else'), null);
});

test('identity routes', () => {
  assert.equal(matchRoute('/users/me').service, 'identity');
  assert.equal(matchRoute('/users/me/avatar').public, undefined);
  const admin = matchRoute('/admin/users/123/role');
  assert.equal(admin.service, 'identity');
  assert.deepEqual(admin.roles, ['ADMIN']);
});

test('system settings: reading is public, changing is for admins', () => {
  assert.equal(matchRoute('/settings').service, 'identity');
  assert.equal(matchRoute('/settings').public, true);
  assert.equal(matchRoute('/settings/anything'), null);
  assert.equal(matchRoute('/admin/settings').service, 'identity');
  assert.deepEqual(matchRoute('/admin/settings').roles, ['ADMIN']);
});

test('issues under a project go to the issue service, the rest of /projects to the project service', () => {
  assert.equal(matchRoute('/projects').service, 'project');
  assert.equal(matchRoute('/projects/abc').service, 'project');
  assert.equal(matchRoute('/projects/abc/members').service, 'project');
  assert.equal(matchRoute('/projects/abc/issues').service, 'issue');
  assert.equal(matchRoute('/projects/abc/sprints').service, 'issue');
  assert.equal(matchRoute('/projects/abc/dashboard').service, 'issue');
  assert.equal(matchRoute('/projects/abc/workload').service, 'issue');
  assert.equal(matchRoute('/projects/abc/reports').service, 'issue');
  assert.equal(matchRoute('/projects/abc/reports/csv').service, 'issue');
  assert.equal(matchRoute('/projects/abc/reportsx').service, 'project');
  assert.equal(matchRoute('/admin/stats/projects').service, 'project');
  assert.equal(matchRoute('/admin/stats/issues').service, 'issue');
  assert.equal(matchRoute('/admin/stats').service, 'identity');
  assert.equal(matchRoute('/projects/abc/activity').service, 'issue');
  assert.equal(matchRoute('/projects/abc/sprints/xyz/start').service, 'issue');
  assert.equal(matchRoute('/projects/abc/issues/PRJ-1/subtasks').service, 'issue');
  assert.equal(matchRoute('/issues/PRJ-1').service, 'issue');
  assert.equal(matchRoute('/notifications').service, 'notification');
});

test('/internal and unknown paths are never routable', () => {
  assert.equal(matchRoute('/internal/users'), null);
  assert.equal(matchRoute('/internal/users/lookup'), null);
  assert.equal(matchRoute('/usersfoo'), null);
  assert.equal(matchRoute('/'), null);
});

test('isSafePath blocks traversal tricks', () => {
  assert.equal(isSafePath('/users/me'), true);
  assert.equal(isSafePath('/users/../admin/users'), false);
  assert.equal(isSafePath('/users/%2e%2e/admin'), false);
  assert.equal(isSafePath('/users%2f..%2fadmin'), false);
  assert.equal(isSafePath('/users//me'), false);
  assert.equal(isSafePath('/users\\me'), false);
  assert.equal(isSafePath('/users/%E0%A4%A'), false); // malformed encoding
});

test('client-supplied identity headers are stripped, gateway ones are set', () => {
  const headers = { 'x-user-id': 'evil', 'x-user-role': 'ADMIN', 'x-internal-api-key': 'k', authorization: 'Bearer t' };
  stripSpoofableHeaders(headers);
  assert.deepEqual(Object.keys(headers), ['authorization']);
  setIdentityHeaders(headers, { id: 'u1', role: 'MEMBER' });
  assert.equal(headers['x-user-id'], 'u1');
  assert.equal(headers['x-user-role'], 'MEMBER');
});
