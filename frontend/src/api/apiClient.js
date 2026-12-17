/** Thrown when the backend answers with an error status such as 404 or 500. */
export class ApiError extends Error {
  /**
   * @param {number} status - HTTP status code, so callers can react to it.
   * @param {{ message?: string, code?: string, details?: Record<string, string> }} [error] - What the backend says about it.
   */
  constructor(status, { message, code, details = {} } = {}) {
    super(message ?? 'Something went wrong. Please try again.');
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    /** Field name -> what is wrong with it. */
    this.details = details;
  }
}

/** Reads the error from our backend. Other servers may answer without JSON. */
async function readError(response) {
  try {
    const { error } = await response.json();
    return error;
  } catch {
    return undefined;
  }
}

/**
 * Sends a request to our backend and returns the JSON answer.
 *
 * WHY every request goes through here: fetch does NOT fail on 404 or 500, so
 * without one shared check, each caller could forget it.
 *
 * @param {string} path - Path after /api, for example '/health'.
 * @param {Omit<RequestInit, 'body'> & { body?: object, token?: string }} [options]
 *   Normal fetch options. body is sent as JSON. token is the access token.
 * @returns {Promise<any>} The parsed JSON body, or null for an empty answer (204).
 * @throws {ApiError} When the status is not 2xx.
 * @throws {Error} When the network fails or the body is not valid JSON.
 */
export async function apiRequest(path, { body, token, ...options } = {}) {
  const request = { ...options };
  if (body) {
    request.body = JSON.stringify(body);
    request.headers = {
      ...request.headers,
      'Content-Type': 'application/json',
    };
  }
  if (token) {
    request.headers = { ...request.headers, Authorization: `Bearer ${token}` };
  }

  const response = await fetch(`/api${path}`, request);

  if (!response.ok) {
    throw new ApiError(response.status, await readError(response));
  }

  return response.status === 204 ? null : response.json();
}
