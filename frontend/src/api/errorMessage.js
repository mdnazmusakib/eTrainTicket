import { ApiError } from './apiClient';

/**
 * @param {Error} error
 * @returns {string} a text that people understand
 */
export function toMessage(error) {
  return error instanceof ApiError
    ? error.message
    : 'The server does not answer. Please try again.';
}
