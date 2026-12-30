import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../src/i18n/en.js';
import ar from '../src/i18n/ar.js';
import { translate } from '../src/i18n/translate.js';
import { activityText } from '../src/lib/activityText.js';

const omar = { id: 'o', name: 'Omar' };
const sara = { id: 's', name: 'Sara' };
const ACTIONS = {
  ISSUE_CREATED: { details: { title: 'Login' } },
  ISSUE_UPDATED: { details: { changes: { priority: { from: 'LOW', to: 'HIGH' }, description: true, dueDate: { from: '2026-12-01', to: null } } } },
  ISSUE_ASSIGNED: { details: { from: null, to: sara } },
  STATUS_CHANGED: { details: { from: 'TODO', to: 'DONE' } },
  ISSUE_DELETED: { details: { title: 'Old' } },
  ISSUE_SPRINT_CHANGED: { details: { from: null, to: 'Sprint 1' } },
  SPRINT_CREATED: {}, SPRINT_UPDATED: {}, SPRINT_DELETED: {}, SPRINT_STARTED: {},
  SPRINT_COMPLETED: { details: { done: 2, unfinished: 1 } },
  SPRINT_EXTENDED: { details: { from: '2026-12-08', to: '2026-12-12', reason: 'More time' } },
  MEMBER_ADDED: { details: { user: sara, role: 'DEVELOPER' } },
  MEMBER_REMOVED: { details: { user: sara } },
};

for (const [lang, dict] of [['en', en], ['ar', ar]]) {
  test(`every action has a sentence in ${lang}, with no missing keys or unfilled placeholders`, () => {
    const t = (k, v) => translate(dict, k, v);
    for (const [action, rest] of Object.entries(ACTIONS)) {
      const text = activityText({ action, actor: omar, issueKey: 'WEB-1', sprint: { name: 'Sprint 1' }, details: {}, ...rest }, t);
      assert.ok(!text.includes('activity.') && !text.includes('{'), `${lang} ${action}: ${text}`);
      assert.ok(text.includes('Omar') || action === 'ISSUE_SPRINT_CHANGED', `${lang} ${action} names the actor: ${text}`);
    }
  });
}

test('English sentences read right', () => {
  const t = (k, v) => translate(en, k, v);
  assert.equal(activityText({ action: 'STATUS_CHANGED', actor: omar, issueKey: 'WEB-1', details: { from: 'TODO', to: 'DONE' } }, t), 'Omar moved WEB-1 from To Do to Done');
  assert.equal(
    activityText({ action: 'STATUS_CHANGED', actor: omar, issueKey: 'WEB-2', details: { from: 'WAITING', to: 'CHECKING', fromName: 'Waiting', toName: 'Checking' } }, t),
    'Omar moved WEB-2 from Waiting to Checking',
  );
  assert.equal(activityText({ action: 'WORKFLOW_UPDATED', actor: omar, details: { moved: 3 } }, t), 'Omar changed the workflow (3 issues moved)');
  assert.equal(activityText({ action: 'ISSUE_ASSIGNED', actor: omar, issueKey: 'WEB-1', details: { to: null } }, t), 'Omar unassigned WEB-1');
  assert.equal(
    activityText({ action: 'SPRINT_EXTENDED', actor: omar, sprint: { name: 'Sprint 3' }, details: { from: 'a', to: 'b', reason: 'QA' } }, t, (x) => x.toUpperCase()),
    'Omar extended Sprint 3 from A to B (QA)',
  );
  assert.equal(
    activityText({ action: 'ISSUE_UPDATED', actor: omar, issueKey: 'WEB-1', details: { changes: { dueDate: { from: null, to: '2027-01-05' } } } }, t, (x) => x),
    'Omar edited WEB-1: due date (No due date → 2027-01-05)',
  );
  assert.equal(activityText({ action: 'MEMBER_LEFT_UNKNOWN', actor: null, details: {} }, t).includes('MEMBER_LEFT_UNKNOWN'), true);
});
