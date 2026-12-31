import test from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
const { api, getAll, setAuthLostHandler, tokenStore } = await import('../src/api/client.js');

const answer = (status, body = {}) => new Response(JSON.stringify(body), { status });
const signedIn = () => tokenStore.set({ accessToken: 'old', refreshToken: 'r1' });
let lost = 0;
setAuthLostHandler(() => { lost += 1; });

/** A server that accepts only the token "new"; `refresh` answers POST /auth/refresh. */
function server(refresh) {
  const seen = [];
  globalThis.fetch = async (url, { headers }) => {
    seen.push(url);
    if (url.endsWith('/auth/refresh')) return refresh();
    return headers.Authorization === 'Bearer new' ? answer(200, { ok: true }) : answer(401, { error: { code: 'TOKEN_EXPIRED' } });
  };
  return seen;
}

test('an expired token is refreshed once for many requests', async () => {
  signedIn();
  const seen = server(() => answer(200, { tokens: { accessToken: 'new', refreshToken: 'r2' } }));
  await Promise.all([api('GET', '/a'), api('GET', '/b'), api('GET', '/c')]);
  assert.equal(seen.filter((u) => u.endsWith('/auth/refresh')).length, 1);
  assert.equal(tokenStore.get().refreshToken, 'r2');
});

test('tokens another tab stored meanwhile are used instead of refreshing again', async () => {
  signedIn();
  const seen = [];
  globalThis.fetch = async (url, { headers }) => {
    seen.push(url);
    if (headers.Authorization === 'Bearer new') return answer(200, {});
    tokenStore.set({ accessToken: 'new', refreshToken: 'r2' }); // the other tab
    return answer(401);
  };
  await api('GET', '/a');
  assert.ok(!seen.some((u) => u.endsWith('/auth/refresh')));
});

test('only a refused refresh signs out; no network, 429 and 5xx keep the session', async () => {
  for (const refresh of [() => { throw new TypeError('network'); }, () => answer(429, { error: { code: 'TOO_MANY_REQUESTS' } }), () => answer(503)]) {
    signedIn();
    server(refresh);
    await assert.rejects(api('GET', '/a'));
    assert.equal(tokenStore.get().refreshToken, 'r1');
  }
  assert.equal(lost, 0);
  server(() => answer(401));
  await assert.rejects(api('GET', '/a'), { status: 401 });
  assert.equal(tokenStore.get(), null);
  assert.equal(lost, 1);
});

test('getAll reads every page', async () => {
  globalThis.fetch = async (url) => {
    const page = Number(new URL(url, 'http://x').searchParams.get('page'));
    return answer(200, { data: [page], pagination: { totalPages: 3 } });
  };
  assert.deepEqual(await getAll('/list'), [1, 2, 3]);
});
