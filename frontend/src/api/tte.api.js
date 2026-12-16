import { authorizedRequest } from './session';

const post = (tripId, path, body) =>
  authorizedRequest(`/tte/trips/${tripId}${path}`, { method: 'POST', body });

/**
 * The button "Arrived".
 *
 * @param {number} tripId
 * @param {number} stopIndex the station that the page has shown
 * @returns {Promise<{ trip: object }>}
 */
export const sendArrival = (tripId, stopIndex) =>
  post(tripId, '/arrival', { stopIndex });

/** @param {number} tripId @param {string} pnr @returns {Promise<{ ticket: object }>} */
export const findTicketOnTrain = (tripId, pnr) =>
  post(tripId, '/tickets/find', { pnr });

/**
 * The TTE has taken the cash, and the passenger gets a seat.
 *
 * @param {number} tripId
 * @param {number} bookingId
 * @returns {Promise<{ upgrade: { seat: string, pricePaisa: number } }>}
 */
export const sellUpgrade = (tripId, bookingId) =>
  post(tripId, '/upgrades', { bookingId });
