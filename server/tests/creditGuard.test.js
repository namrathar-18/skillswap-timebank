import test from 'node:test';
import assert from 'node:assert/strict';

import {
  availableCredits,
  buildAdjustmentFilter,
  canAfford,
} from '../src/services/creditGuard.js';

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

test('open bookings reduce what is available to promise', () => {
  assert.equal(availableCredits(5, 0), 5);
  assert.equal(availableCredits(5, 3), 2);
  assert.equal(availableCredits(5, 5), 0);
});

test('a booking is affordable only against uncommitted credits', () => {
  // 3 credits, nothing booked yet: a 3-credit session is fine.
  assert.equal(canAfford(3, 0, 3), true);
  // Same balance, but those 3 credits are already promised elsewhere.
  assert.equal(canAfford(3, 3, 3), false);
});

test('the second identical booking is refused where the first was allowed', () => {
  const balance = 3;
  const cost = 3;
  let committed = 0;

  assert.equal(canAfford(balance, committed, cost), true, 'first booking');
  committed += cost;
  assert.equal(canAfford(balance, committed, cost), false, 'second booking');
});

test('spending exactly the available balance is allowed', () => {
  assert.equal(canAfford(10, 7, 3), true);
  assert.equal(canAfford(10, 8, 3), false);
});

test('an over-committed balance refuses everything', () => {
  // Bookings made before this check existed can leave available negative.
  assert.equal(availableCredits(2, 9), -7);
  assert.equal(canAfford(2, 9, 1), false);
});
