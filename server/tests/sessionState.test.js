import test from 'node:test';
import assert from 'node:assert/strict';

import { SESSION_ACTIONS, resolveAction } from '../src/services/sessionState.js';

test('accept and decline map to their statuses', () => {
  assert.equal(resolveAction('accept'), 'accepted');
  assert.equal(resolveAction('decline'), 'declined');
});

test('anything that is not an exact action is rejected, not treated as a decline', () => {
  for (const bad of ['Accept', 'ACCEPT', 'accepted', 'reject', '', ' accept']) {
    assert.equal(resolveAction(bad), null, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test('a missing or non-string action is rejected', () => {
  for (const bad of [undefined, null, 0, 1, {}, [], true]) {
    assert.equal(resolveAction(bad), null, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test('inherited object properties are not mistaken for actions', () => {
  assert.equal(resolveAction('toString'), null);
  assert.equal(resolveAction('constructor'), null);
});

test('the action table is frozen', () => {
  assert.ok(Object.isFrozen(SESSION_ACTIONS));
});
