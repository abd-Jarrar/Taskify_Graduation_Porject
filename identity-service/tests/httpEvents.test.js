import test from 'node:test';
import assert from 'node:assert/strict';
import { httpSender } from '../src/events/http.js';

const row = (event) => ({ event_id: 'e1', event, payload: { a: 1 }, created_at: new Date(0) });
const setup = (answer) => {
  const calls = [];
  const logs = [];
  const send = httpSender({
    apiKey: 'k',
    log: { warn: (m) => logs.push(m), error: (m) => logs.push(m) },
    targets: [{ name: 'issue', url: 'http://i', events: ['x'] }, { name: 'notification', url: 'http://n', events: ['x', 'y'], optional: true }],
    fetchFn: async (url, options) => {
      calls.push({ url, ...options });
      return answer(url);
    },
  });
  return { send, calls, logs };
};
const ok = () => ({ ok: true, status: 200 });

test('an event goes to every service that wants it, with its id and the key', async () => {
  const { send, calls } = setup(ok);
  await send(row('x'));
  await send(row('y'));
  await send(row('z'));
  assert.deepEqual(calls.map((c) => c.url), ['http://i/internal/events', 'http://n/internal/events', 'http://n/internal/events']);
  assert.equal(calls[0].headers['x-internal-api-key'], 'k');
  assert.deepEqual(JSON.parse(calls[0].body), { id: 'e1', event: 'x', payload: { a: 1 }, occurredAt: '1970-01-01T00:00:00.000Z' });
});

test('a service that is down holds the event back, an optional one does not', async () => {
  const down = (name) => (url) => {
    if (url.includes(name)) throw new Error('ECONNREFUSED');
    return ok();
  };
  await assert.rejects(setup(down('//i')).send(row('x')), /issue is not reachable/);
  const { send, logs } = setup(down('//n'));
  await send(row('x'));
  assert.equal(logs.length, 1);
});

test('an event that always fails is dropped after 5 attempts, so it cannot block the others', async () => {
  const { send, logs } = setup((url) => (url.includes('//i') ? { ok: false, status: 500 } : ok()));
  for (let i = 0; i < 4; i += 1) await assert.rejects(send(row('x')), /answered 500/);
  await send(row('x'));
  assert.deepEqual(logs, ['event dropped after repeated failures']);
});
