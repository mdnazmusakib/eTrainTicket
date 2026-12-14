import { apiRequest } from './apiClient';
import { authorizedRequest, forgetSession, saveSession } from './session';

/**
 * @typedef {object} User
 * @property {number} id
 * @property {string} name
 * @property {string} email
 * @property {string} phone
 * @property {'USER' | 'ORGANIZER' | 'COUNTER_STAFF' | 'TTE' | 'ADMIN'} role
 * @property {boolean} isVerified
 */

/** @param {{ name: string, email: string, phone: string, nid: string, password: string }} account */
export function register(account) {
  return apiRequest('/auth/register', { method: 'POST', body: account });
}

/**
 * @param {{ phone: string, password: string }} input
 * @returns {Promise<User>}
 */
export async function login(input) {
  return saveSession(
    await apiRequest('/auth/login', { method: 'POST', body: input }),
  );
}

export async function logout() {
  await forgetSession();
  await apiRequest('/auth/logout', { method: 'POST' });
}

/**
 * @param {string} code
 * @returns {Promise<User>}
 */
export async function verifyEmail(code) {
  const { user } = await authorizedRequest('/auth/verify-email', {
    method: 'POST',
    body: { code },
  });

  return user;
}

export function resendCode() {
  return authorizedRequest('/auth/verify-email/resend', { method: 'POST' });
}
