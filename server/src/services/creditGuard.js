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
