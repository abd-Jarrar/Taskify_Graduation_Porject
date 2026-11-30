import test from 'node:test';
import assert from 'node:assert/strict';
import { drainOutbox, handleDelivery, toEnvelope } from '../src/events/core.js';

// A tiny fake of pg.Pool: records queries; the SELECT returns the given rows.
function fakePool(rows) {
  const log = [];
  const client = {
    query: async (sql, params) => {
      log.push({ sql: sql.trim().split(/\s+/)[0], params });
      if (sql.includes('FROM outbox')) return { rows };
      return { rows: [] };
    },
    release: () => log.push({ sql: 'RELEASE' }),
  };
  return { pool: { connect: async () => client }, log };
}
const row = (id) => ({ id, event_id: `e${id}`, event: 'x.y', payload: { n: id }, created_at: new Date('2026-01-01T00:00:00Z') });
const marked = (log) => log.filter((l) => l.sql === 'UPDATE').map((l) => l.params[0]);

test('drainOutbox sends every row in order and marks each one', async () => {
  const { pool, log } = fakePool([row(1), row(2)]);
  const sentIds = [];
  const r = await drainOutbox({ pool, send: async (x) => sentIds.push(x.id) });
  assert.deepEqual(sentIds, [1, 2]);
  assert.deepEqual(marked(log), [1, 2]);
  assert.deepEqual({ sent: r.sent, remaining: r.remaining, failure: r.failure }, { sent: 2, remaining: 0, failure: null });
  assert.equal(log.at(-2).sql, 'COMMIT');
});

test('drainOutbox stops at the first failure but still commits what was confirmed', async () => {
  const { pool, log } = fakePool([row(1), row(2), row(3)]);
  const r = await drainOutbox({ pool, send: async (x) => { if (x.id === 2) throw new Error('broker down'); } });
  assert.deepEqual(marked(log), [1]); // 2 and 3 stay unsent
  assert.equal(r.sent, 1);
  assert.equal(r.remaining, 2);
  assert.equal(r.failure.message, 'broker down');
  assert.ok(log.some((l) => l.sql === 'COMMIT'));
});

test('toEnvelope has the event id, name, payload and time', () => {
  assert.deepEqual(toEnvelope(row(7)), { id: 'e7', event: 'x.y', payload: { n: 7 }, occurredAt: '2026-01-01T00:00:00.000Z' });
});

function fakeChannel() {
  const calls = [];
  return { calls, ack: (m) => calls.push(['ack']), nack: (m, all, requeue) => calls.push(['nack', requeue]) };
}
const msg = (body, redelivered = false) => ({ content: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)), fields: { redelivered } });
const log = { error: () => {} };

test('handleDelivery acks on success', async () => {
  const channel = fakeChannel();
  const seen = [];
  const r = await handleDelivery({ channel, msg: msg({ id: '1', event: 'a', payload: {} }), handle: async (e) => seen.push(e.event), log });
  assert.equal(r, 'acked');
  assert.deepEqual(seen, ['a']);
  assert.deepEqual(channel.calls, [['ack']]);
});

test('handleDelivery retries once, then dead-letters', async () => {
  const boom = async () => { throw new Error('boom'); };
  const first = fakeChannel();
  assert.equal(await handleDelivery({ channel: first, msg: msg({ event: 'a', payload: {} }), handle: boom, log }), 'retry');
  assert.deepEqual(first.calls, [['nack', true]]);

  const second = fakeChannel();
  assert.equal(await handleDelivery({ channel: second, msg: msg({ event: 'a', payload: {} }, true), handle: boom, log }), 'dead');
  assert.deepEqual(second.calls, [['nack', false]]);
});

test('handleDelivery dead-letters malformed messages without calling the handler', async () => {
  for (const bad of ['not json', '{"event":1,"payload":{}}', '{"event":"a"}', 'null']) {
    const channel = fakeChannel();
    let called = false;
    const r = await handleDelivery({ channel, msg: msg(bad), handle: async () => { called = true; }, log });
    assert.equal(r, 'dead');
    assert.equal(called, false);
    assert.deepEqual(channel.calls, [['nack', false]]);
  }
});
