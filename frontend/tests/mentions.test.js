import test from 'node:test';
import assert from 'node:assert/strict';
import { activeMention, decodeBody, encodeMentions, toEditable } from '../src/lib/mentions.js';

const SARA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Sara' };
const SARA_ALI = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Sara Ali' };
const OMAR = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'عمر' };

test('encode replaces @Name by the id token', () => {
  assert.equal(encodeMentions('hi @Sara, look', [SARA]), `hi @[${SARA.id}], look`);
});

test('longest name wins: @Sara Ali is not read as @Sara', () => {
  assert.equal(encodeMentions('ping @Sara Ali now', [SARA, SARA_ALI]), `ping @[${SARA_ALI.id}] now`);
});

test('a name that continues into a longer word is not a mention', () => {
  assert.equal(encodeMentions('hi @Saraa', [SARA]), 'hi @Saraa');
});

test('an @ glued to a word (an email) is not a mention', () => {
  assert.equal(encodeMentions('mail x@Sara', [SARA]), 'mail x@Sara');
});

test('the first valid occurrence is used, Arabic names work', () => {
  assert.equal(encodeMentions('@عمر شكرا @عمر', [OMAR]), `@[${OMAR.id}] شكرا @عمر`);
});

test('a person who was removed from the text is simply not encoded', () => {
  assert.equal(encodeMentions('no mention here', [SARA]), 'no mention here');
});

test('decodeBody splits text and mentions, falling back for unknown ids', () => {
  const parts = decodeBody(`a @[${SARA.id}] b @[${OMAR.id}]`, [SARA], '?');
  assert.deepEqual(parts, [
    { type: 'text', text: 'a ' },
    { type: 'mention', id: SARA.id, name: 'Sara' },
    { type: 'text', text: ' b ' },
    { type: 'mention', id: OMAR.id, name: '?' },
  ]);
});

test('toEditable turns tokens back into @Name and returns the chosen people', () => {
  const { text, chosen } = toEditable(`hi @[${SARA.id}]`, [SARA]);
  assert.equal(text, 'hi @Sara');
  assert.deepEqual(chosen, [SARA]);
});

test('activeMention finds the @query before the caret', () => {
  assert.deepEqual(activeMention('hello @sa', 9), { start: 6, query: 'sa' });
  assert.deepEqual(activeMention('@', 1), { start: 0, query: '' });
  assert.equal(activeMention('hello sara', 10), null);
  assert.equal(activeMention('a@b', 3), null);
});
