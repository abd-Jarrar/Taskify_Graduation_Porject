import test from 'node:test';
import assert from 'node:assert/strict';
import { addedMentions, extractMentions } from '../src/domain/mentions.js';
import { accessOf, canComment, canDeleteComment, canEditComment } from '../src/domain/permissions.js';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const as = (role, userRole = 'MEMBER') => accessOf({ id: 'me', role: userRole }, { isMember: true, role });

test('extractMentions finds distinct ids in order, case-insensitively', () => {
  assert.deepEqual(extractMentions(`hi @[${A}] and @[${B}] and again @[${A.toUpperCase()}]`), [A, B]);
});

test('extractMentions ignores plain @names and malformed tokens', () => {
  assert.deepEqual(extractMentions('hi @Sara and @[not-a-uuid] and @[]'), []);
});

test('addedMentions returns only ids that are new', () => {
  assert.deepEqual(addedMentions([A], [A, B]), [B]);
  assert.deepEqual(addedMentions([A, B], [A]), []);
});

test('only Manager and Developer can comment', () => {
  assert.equal(canComment(as('MANAGER')), true);
  assert.equal(canComment(as('DEVELOPER')), true);
  assert.equal(canComment(as('VIEWER')), false);
});

test('edit is author only; delete is author or Manager', () => {
  const mine = { author_id: 'me' };
  const theirs = { author_id: 'other' };
  assert.equal(canEditComment(as('DEVELOPER'), mine, 'me'), true);
  assert.equal(canEditComment(as('MANAGER'), theirs, 'me'), false);
  assert.equal(canDeleteComment(as('MANAGER'), theirs, 'me'), true);
  assert.equal(canDeleteComment(as('DEVELOPER'), theirs, 'me'), false);
  assert.equal(canDeleteComment(as('DEVELOPER'), mine, 'me'), true);
  assert.equal(canEditComment(as('VIEWER'), mine, 'me'), false);
});
