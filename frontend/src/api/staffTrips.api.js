import { authorizedRequest } from './session';

/**
 * Cancels a whole trip. Nobody can undo it (R22.11).
 *
 * @param {'admin' | 'organizer'} area - The role has its own address.
 * @param {number} tripId
 * @param {string} reason - The passengers read it.
 */
export function cancelTrip(area, tripId, reason) {
  return authorizedRequest(`/${area}/trips/${tripId}/cancel`, {
    method: 'POST',
    body: { reason },
  });
}
