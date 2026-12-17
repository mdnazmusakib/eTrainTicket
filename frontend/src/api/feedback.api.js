import { authorizedRequest } from './session';

/**
 * Sends what the user says about a journey. It works only once.
 *
 * @param {number} bookingId
 * @param {{ stars?: number, review?: string, complaint?: string }} feedback
 * @returns {Promise<object>} the booking, as GET /bookings/:id
 */
export async function sendFeedback(bookingId, feedback) {
  const { booking } = await authorizedRequest(
    `/bookings/${bookingId}/feedback`,
    { method: 'POST', body: feedback },
  );

  return booking;
}
