/**
 * Allowed responses to a pending session request, and the status each one
 * produces.
 *
 * This is a lookup rather than a boolean check on purpose: the controller used
 * to treat *any* value that wasn't exactly 'accept' as a decline, so a typo, a
 * different casing, or a missing field silently declined the request and
 * returned 200. 'declined' is terminal — cancelSession refuses to touch it — so
 * that mistake was unrecoverable for both users.
 */
export const SESSION_ACTIONS = Object.freeze({
  accept: 'accepted',
  decline: 'declined',
});

/**
 * Map a client-supplied action to the status it should produce.
 *
 * @param {unknown} action
 * @returns {string|null} the next status, or null if the action is not allowed
 */
export function resolveAction(action) {
  if (typeof action !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(SESSION_ACTIONS, action)
    ? SESSION_ACTIONS[action]
    : null;
}
