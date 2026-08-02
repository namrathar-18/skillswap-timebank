/**
 * Query filters for atomic credit adjustments.
 *
 * The ledger used to read a balance, add to it in JS, and write it back. Two
 * adjustments running against the same user interleave on those awaits: both
 * read the same starting balance and the second write overwrites the first, so
 * one movement disappears while its Transaction row still claims it happened.
 *
 * Building the guard into the filter instead lets the database evaluate the
 * precondition and the increment as one operation, so a concurrent adjustment
 * either matches the document or doesn't — it can never act on a stale read.
 */

/**
 * Filter that matches the user only if the adjustment is safe to apply.
 *
 * Debits carry a balance precondition so credits can never go negative; credits
 * only need the user to exist.
 *
 * @param {unknown} userId
 * @param {number} amount positive to credit, negative to debit
 * @returns {object} a MongoDB filter
 */
export function buildAdjustmentFilter(userId, amount) {
  const filter = { _id: userId };
  if (amount < 0) {
    filter.credits = { $gte: -amount };
  }
  return filter;
}

/**
 * Credits a member can still promise, once open bookings are accounted for.
 *
 * A pending or accepted session is a promise to pay on completion, but nothing
 * is deducted until it settles. Checking a new booking against the raw balance
 * therefore approves every request in isolation, and only the first one can
 * actually settle.
 *
 * @param {number} balance current credit balance
 * @param {number} committed credits owed to bookings that have not settled
 * @returns {number} may be negative if bookings were made before this check existed
 */
export function availableCredits(balance, committed) {
  return balance - committed;
}

/**
 * Whether a member can take on one more booking at `cost` credits.
 *
 * @param {number} balance
 * @param {number} committed
 * @param {number} cost
 * @returns {boolean}
 */
export function canAfford(balance, committed, cost) {
  return availableCredits(balance, committed) >= cost;
}
