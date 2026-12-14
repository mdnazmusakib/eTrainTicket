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
