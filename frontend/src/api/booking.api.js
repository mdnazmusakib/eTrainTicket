import { authorizedRequest } from './session';

/**
 * Sends the code for the cancellation by SMS.
 *
 * @param {number} bookingId
 */
export async function requestCancelCode(bookingId) {
  await authorizedRequest(`/bookings/${bookingId}/cancel/code`, {
    method: 'POST',
  });
}

/**
 * @param {number} bookingId
 * @param {{ code: string, refundPaisa: number }} input - refundPaisa is the amount on the page. When it is not right any more, the server cancels nothing.
 * @returns {Promise<object>} the booking, as GET /bookings/:id
 */
export async function cancelBooking(bookingId, input) {
  const { booking } = await authorizedRequest(`/bookings/${bookingId}/cancel`, {
    method: 'POST',
    body: input,
  });

  return booking;
}
