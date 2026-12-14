// P2 subtask 4, part 2: login pages (2026-12-15).
// Study snapshot, not maintained, not imported by the app.
// It was frontend/src/api/session.js. It failed 4 tests: see ../explanation.md.

import { apiRequest } from './apiClient';

let accessToken = null;
let reportSessionEnd = () => {};

export function onSessionEnd(listener) {
  reportSessionEnd = listener;
}

export function saveSession(session) {
  accessToken = session.accessToken;
  return session.user;
}

export async function forgetSession() {
  accessToken = null;
}

export async function refreshSession() {
  const session = await apiRequest('/auth/refresh', { method: 'POST' });
  return saveSession(session);
}

export async function authorizedRequest(path, options) {
  try {
    return await apiRequest(path, { ...options, token: accessToken });
  } catch {
    // Maybe the token is too old. Get a new one and try again.
    try {
      await refreshSession();
    } catch (error) {
      reportSessionEnd();
      throw error;
    }
    return apiRequest(path, { ...options, token: accessToken });
  }
}
