import { authorizedRequest, saveSession } from './session';

/** @typedef {import('./auth.api').User} User */

/**
 * @param {string} path
 * @param {object} body
 * @returns {Promise<User>}
 */
async function postForUser(path, body) {
  const { user } = await authorizedRequest(path, { method: 'POST', body });

  return user;
}

/**
 * @param {string} name
 * @returns {Promise<User>}
 */
export async function changeName(name) {
  const { user } = await authorizedRequest('/profile', {
    method: 'PATCH',
    body: { name },
  });

  return user;
}

/** @param {{ email: string, currentPassword: string }} input */
export function requestEmailChange(input) {
  return authorizedRequest('/profile/email', { method: 'POST', body: input });
}

/** @param {string} code */
export function confirmEmailChange(code) {
  return postForUser('/profile/email/confirm', { code });
}

/** @param {{ phone: string, currentPassword: string }} input */
export function requestPhoneChange(input) {
  return authorizedRequest('/profile/phone', { method: 'POST', body: input });
}

/** @param {string} code */
export function confirmPhoneChange(code) {
  return postForUser('/profile/phone/confirm', { code });
}

/**
 * All other logins end. This one continues with a new token.
 *
 * @param {{ currentPassword: string, newPassword: string }} input
 * @returns {Promise<User>}
 */
export async function changePassword(input) {
  return saveSession(
    await authorizedRequest('/profile/password', {
      method: 'PUT',
      body: input,
    }),
  );
}

/** @returns {Promise<{ id: number, phone: string, text: string, createdAt: string }[]>} Newest first. */
export async function getSms(options) {
  const { messages } = await authorizedRequest('/sms', options);

  return messages;
}
