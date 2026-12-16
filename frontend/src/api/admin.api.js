import { authorizedRequest } from './session';

/** @typedef {import('./auth.api').User} User */

/**
 * @param {string} phone - The whole number.
 * @returns {Promise<User>}
 */
export async function findUser(phone) {
  const query = new URLSearchParams({ phone });
  const { user } = await authorizedRequest(`/admin/users?${query}`);

  return user;
}

/**
 * @param {number} userId
 * @param {string} role
 * @returns {Promise<User>}
 */
export async function changeRole(userId, role) {
  const { user } = await authorizedRequest(`/admin/users/${userId}/role`, {
    method: 'PATCH',
    body: { role },
  });

  return user;
}

/**
 * Cancels a whole trip. Nobody can undo it (R22.11).
 *
 * @param {number} tripId
 * @param {string} reason - The passengers read it.
 */
export function cancelTrip(tripId, reason) {
  return authorizedRequest(`/admin/trips/${tripId}/cancel`, {
    method: 'POST',
    body: { reason },
  });
}
