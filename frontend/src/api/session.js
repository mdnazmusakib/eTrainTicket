import { apiRequest } from './apiClient';

// WHY only in memory, and never in localStorage: an injected script could read
// it there. After a page reload, the refresh cookie brings a new one.
let accessToken = null;

/** The refresh that is running now, or null. */
let runningRefresh = null;

let reportSessionEnd = () => {};

/**
 * @param {() => void} listener - Called when the login has ended on the server.
 * @returns {() => void} Stops listening.
 */
export function onSessionEnd(listener) {
  reportSessionEnd = listener;

  return () => {
    reportSessionEnd = () => {};
  };
}

/**
 * Remembers the access token of a login or a refresh.
 *
 * @param {{ accessToken: string, user: object }} session
 * @returns {object} The user.
 */
export function saveSession(session) {
  accessToken = session.accessToken;

  return session.user;
}

/** @returns {string | null} for the live connection, which is no normal request */
export function getAccessToken() {
  return accessToken;
}

/** Forgets the access token. It waits for a running refresh, which would bring a new one. */
export async function forgetSession() {
  await runningRefresh?.catch(() => {});
  accessToken = null;
}

/**
 * Gets a new access token with the refresh cookie.
 *
 * WHY only one at a time: a page can send several requests together, and all
 * get a 401 when the token is too old. They share one refresh.
 *
 * @returns {Promise<object>} The user.
 */
export function refreshSession() {
  runningRefresh ??= apiRequest('/auth/refresh', { method: 'POST' })
    .then(saveSession)
    .finally(() => {
      runningRefresh = null;
    });

  return runningRefresh;
}

/**
 * Like apiRequest, but as the logged-in user. When the access token is too old,
 * it gets a new one and sends the request again, once.
 *
 * @param {string} path
 * @param {Parameters<typeof apiRequest>[1]} [options]
 * @returns {Promise<any>}
 */
export async function authorizedRequest(path, options) {
  try {
    return await apiRequest(path, { ...options, token: accessToken });
  } catch (error) {
    if (error.status !== 401) {
      throw error;
    }
  }

  try {
    await refreshSession();
  } catch (error) {
    // Without a network the login may still be fine, so only a 401 ends it.
    if (error.status === 401) {
      accessToken = null;
      reportSessionEnd();
    }
    throw error;
  }

  return apiRequest(path, { ...options, token: accessToken });
}
