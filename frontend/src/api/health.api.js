import { apiRequest } from './apiClient';

/**
 * Asks the backend whether it is running.
 *
 * @param {RequestInit} [options]
 * @returns {Promise<{ status: string }>}
 */
export function getHealth(options) {
  return apiRequest('/health', options);
}
