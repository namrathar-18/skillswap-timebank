import User from '../models/User.js';
import Transaction from '../models/Transaction.js';
import { buildAdjustmentFilter } from './creditGuard.js';

/**
 * Adjust a user's credit balance and record a ledger entry.
 *
 * The balance check and the write are a single conditional update, so
 * concurrent adjustments serialise on the document instead of racing through a
 * read-modify-write. `balanceAfter` is taken from the updated document rather
 * than computed here, so the ledger always records the balance that actually
 * landed.
 */
export async function adjustCredits(userId, amount, type, { session, note = '' } = {}) {
  const user = await User.findOneAndUpdate(
    buildAdjustmentFilter(userId, amount),
    { $inc: { credits: amount } },
    { new: true }
  );

  if (!user) {
    // No match means either the user is gone or the debit would overdraw them.
    if (!(await User.exists({ _id: userId }))) {
      throw new Error('User not found for credit adjustment');
    }
    const err = new Error('Insufficient time-credits');
    err.status = 400;
    throw err;
  }

  await Transaction.create({
    user: userId,
    amount,
    balanceAfter: user.credits,
    type,
    session: session || undefined,
    note,
  });

  return user.credits;
}

/** Move credits from learner to teacher when a session completes. */
export async function settleSession(sessionDoc) {
  await adjustCredits(sessionDoc.learner, -sessionDoc.credits, 'spent', {
    session: sessionDoc._id,
    note: 'Session completed — paid teacher',
  });
  await adjustCredits(sessionDoc.teacher, sessionDoc.credits, 'earned', {
    session: sessionDoc._id,
    note: 'Session completed — taught learner',
  });
}
