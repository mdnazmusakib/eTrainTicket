import { authorizedRequest } from './session';

const post = (tripId, path, body) =>
  authorizedRequest(`/tte/trips/${tripId}${path}`, { method: 'POST', body });

/**
 * @param {number} tripId
 * @param {{ pnr: string } | { nid: string }} search
 * @returns {Promise<{ tickets: object[] }>}
 */
export const findTicketsOnTrain = (tripId, search) =>
  post(tripId, '/tickets/find', search);

/**
 * The TTE has taken the cash, and the passenger gets a seat.
 *
 * @param {number} tripId
 * @param {{ bookingId: number, coachId: number, seatNumber: number }} sale
 * @returns {Promise<{ upgrade: { seat: string, pricePaisa: number } }>}
 */
export const sellUpgrade = (tripId, sale) => post(tripId, '/upgrades', sale);
