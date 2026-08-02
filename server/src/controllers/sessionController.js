import Session from '../models/Session.js';
import Skill from '../models/Skill.js';
import { asyncHandler } from '../middleware/error.js';
import { settleSession } from '../services/timebank.js';
import { SESSION_ACTIONS, resolveAction } from '../services/sessionState.js';
import { availableCredits, canAfford } from '../services/creditGuard.js';

/** Learner requests a session for a skill. Credits are checked but only moved on completion. */
export const requestSession = asyncHandler(async (req, res) => {
  const { skillId, message, scheduledAt } = req.body;
  const skill = await Skill.findById(skillId);
  if (!skill || !skill.isActive) return res.status(404).json({ message: 'Skill not available' });

  if (String(skill.owner) === String(req.user._id)) {
    return res.status(400).json({ message: 'You cannot book your own skill' });
  }
  // Credits already promised to bookings that haven't settled. A pending or
  // accepted session is a commitment to pay on completion, but nothing leaves
  // the balance until it does — so checking each request against the raw
  // balance approves them all in isolation. A learner with 3 credits could open
  // any number of 3-credit bookings, and only the first could ever settle; the
  // rest fail at completion, after the teaching has already happened.
  const [committed] = await Session.aggregate([
    { $match: { learner: req.user._id, status: { $in: ['pending', 'accepted'] } } },
    { $group: { _id: null, total: { $sum: '$credits' } } },
  ]);
  const alreadyCommitted = committed?.total ?? 0;

  if (!canAfford(req.user.credits, alreadyCommitted, skill.creditsPerSession)) {
    const available = availableCredits(req.user.credits, alreadyCommitted);
    return res.status(400).json({
      message:
        `You need ${skill.creditsPerSession} credit(s) and have ${available} available ` +
        `(${req.user.credits} total, ${alreadyCommitted} committed to open bookings). ` +
        `Teach a skill to earn more!`,
    });
  }

  const session = await Session.create({
    skill: skill._id,
    teacher: skill.owner,
    learner: req.user._id,
    credits: skill.creditsPerSession,
    message,
    scheduledAt,
  });

  res.status(201).json({ session });
});

export const listMySessions = asyncHandler(async (req, res) => {
  const { role } = req.query; // 'teaching' | 'learning' | undefined
  const filter =
    role === 'teaching'
      ? { teacher: req.user._id }
      : role === 'learning'
      ? { learner: req.user._id }
      : { $or: [{ teacher: req.user._id }, { learner: req.user._id }] };

  const sessions = await Session.find(filter)
    .populate('skill', 'title category')
    .populate('teacher', 'name avatar')
    .populate('learner', 'name avatar')
    .sort('-createdAt');

  res.json({ sessions });
});

/** Teacher accepts or declines a pending request. */
export const respondToSession = asyncHandler(async (req, res) => {
  const nextStatus = resolveAction(req.body.action);
  if (!nextStatus) {
    return res.status(400).json({
      message: `action must be one of: ${Object.keys(SESSION_ACTIONS).join(', ')}`,
    });
  }

  const session = await Session.findById(req.params.id);
  if (!session) return res.status(404).json({ message: 'Session not found' });
  if (String(session.teacher) !== String(req.user._id)) {
    return res.status(403).json({ message: 'Only the teacher can respond to this request' });
  }
  if (session.status !== 'pending') {
    return res.status(400).json({ message: `Session already ${session.status}` });
  }

  session.status = nextStatus;
  await session.save();
  res.json({ session });
});

/** Learner (or teacher) marks an accepted session complete → credits settle. */
export const completeSession = asyncHandler(async (req, res) => {
  const session = await Session.findById(req.params.id).populate('skill');
  if (!session) return res.status(404).json({ message: 'Session not found' });

  const isParticipant =
    String(session.teacher) === String(req.user._id) ||
    String(session.learner) === String(req.user._id);
  if (!isParticipant) return res.status(403).json({ message: 'Not your session' });
  if (session.status !== 'accepted') {
    return res.status(400).json({ message: 'Only accepted sessions can be completed' });
  }

  // Claim the session before settling. The status check above and the write
  // below used to sit either side of an await, so two requests could both pass
  // it and both transfer credits — minting credits that never existed. A
  // conditional update makes the transition the thing that decides the winner:
  // the duplicate matches no document and settles nothing.
  const claimed = await Session.findOneAndUpdate(
    { _id: session._id, status: 'accepted' },
    { status: 'completed' },
    { new: true }
  );
  if (!claimed) {
    return res.status(400).json({ message: 'Only accepted sessions can be completed' });
  }

  try {
    await settleSession(session);
  } catch (err) {
    // Settlement failed after the claim; hand the session back so it can be retried.
    await Session.findByIdAndUpdate(session._id, { status: 'accepted' });
    throw err;
  }

  if (session.skill) {
    await Skill.findByIdAndUpdate(session.skill._id, { $inc: { sessionsCompleted: 1 } });
  }

  res.json({ session: claimed, message: 'Session completed and credits transferred' });
});

export const cancelSession = asyncHandler(async (req, res) => {
  const session = await Session.findById(req.params.id);
  if (!session) return res.status(404).json({ message: 'Session not found' });
  const isParticipant =
    String(session.teacher) === String(req.user._id) ||
    String(session.learner) === String(req.user._id);
  if (!isParticipant) return res.status(403).json({ message: 'Not your session' });
  if (['completed', 'declined'].includes(session.status)) {
    return res.status(400).json({ message: `Cannot cancel a ${session.status} session` });
  }
  session.status = 'cancelled';
  await session.save();
  res.json({ session });
});
