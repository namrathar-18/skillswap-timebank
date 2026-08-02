import test from 'node:test';
import assert from 'node:assert/strict';

import { buildAdjustmentFilter } from '../src/services/creditGuard.js';

test('a credit only requires the user to exist', () => {
  assert.deepEqual(buildAdjustmentFilter('u1', 5), { _id: 'u1' });
});

test('a debit carries a balance precondition', () => {
  assert.deepEqual(buildAdjustmentFilter('u1', -3), {
    _id: 'u1',
    credits: { $gte: 3 },
  });
});

test('the precondition covers the full debit, so the balance cannot go negative', () => {
  const { credits } = buildAdjustmentFilter('u1', -10);
  // A user sitting exactly on the amount may spend it; one credit short may not.
  assert.ok(10 >= credits.$gte, 'exact balance should match');
  assert.ok(!(9 >= credits.$gte), 'insufficient balance should not match');
});

test('a zero adjustment needs no precondition', () => {
  assert.deepEqual(buildAdjustmentFilter('u1', 0), { _id: 'u1' });
});
