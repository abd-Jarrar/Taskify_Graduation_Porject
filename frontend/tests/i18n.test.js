import test from 'node:test';
import assert from 'node:assert/strict';
import ar from '../src/i18n/ar.js';
import en from '../src/i18n/en.js';
import { translate } from '../src/i18n/translate.js';

test('Arabic and English have exactly the same keys', () => {
  const a = Object.keys(ar).sort();
  const e = Object.keys(en).sort();
  assert.deepEqual(a.filter((k) => !(k in en)), [], 'keys only in ar.js');
  assert.deepEqual(e.filter((k) => !(k in ar)), [], 'keys only in en.js');
});

test('every text has the same {placeholders} in both languages', () => {
  const names = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((n, i, all) => all.indexOf(n) === i).sort().join();
  for (const key of Object.keys(en)) {
    assert.equal(names(ar[key]), names(en[key]), `placeholders differ for ${key}`);
  }
});

test('no empty texts', () => {
  for (const dict of [en, ar]) for (const [k, v] of Object.entries(dict)) assert.ok(v.trim().length > 0, k);
});

test('translate fills placeholders, falls back to English, then to the key', () => {
  assert.equal(translate({ x: 'Hi {name}' }, 'x', { name: 'Sara' }), 'Hi Sara');
  assert.equal(translate({}, 'common.close'), en['common.close']);
  assert.equal(translate({}, 'no.such.key'), 'no.such.key');
  assert.equal(translate({ x: '{a} {b}' }, 'x', { a: 1 }), '1 {b}');
});

test('the error codes the backends send have a message', async () => {
  const codes = ['INVALID_CREDENTIALS', 'EMAIL_TAKEN', 'ALREADY_MEMBER', 'LAST_MANAGER', 'KEY_TAKEN', 'TOO_MANY_REQUESTS', 'FORBIDDEN', 'PROJECT_NOT_FOUND', 'ISSUE_NOT_FOUND'];
  for (const c of codes) assert.ok(`err.${c}` in en && `err.${c}` in ar, c);
});

test('counted words follow the rules of the language', () => {
  const late = (n) => translate(ar, 'due.overdueBy', { n }, 'ar');
  assert.deepEqual([1, 2, 5, 11, 100].map(late), ['متأخرة يومًا واحدًا', 'متأخرة يومين', 'متأخرة 5 أيام', 'متأخرة 11 يومًا', 'متأخرة 100 يوم']);
  assert.equal(translate(en, 'due.inDays', { n: 1 }), 'In 1 day');
  assert.equal(translate(en, 'due.inDays', { n: 3 }), 'In 3 days');
  assert.equal(translate({}, 'due.inDays', { n: 3 }, 'ar'), 'In 3 days'); // the English fallback keeps English rules
});
