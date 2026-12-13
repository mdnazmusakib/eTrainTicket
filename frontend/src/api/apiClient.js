/** Thrown when the backend answers with an error status such as 404 or 500. */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {number} status - HTTP status code, so callers can react to it.
   */
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Sends a request to our backend and returns the JSON answer.
 *
 * WHY every request goes through here: fetch does NOT fail on 404 or 500, so
 * without one shared check, each caller could forget it.
 *
 * @param {string} path - Path after /api, for example '/health'.
 * @param {RequestInit} [options] - Normal fetch options, such as signal.
 * @returns {Promise<any>} The parsed JSON body.
 * @throws {ApiError} When the status is not 2xx.
 * @throws {Error} When the network fails or the body is not valid JSON.
 */
export async function apiRequest(path, options) {
  const response = await fetch(`/api${path}`, options);

  if (!response.ok) {
    throw new ApiError(
      `Request to ${path} failed with status ${response.status}`,
      response.status,
    );
  }

  return response.json();
}
