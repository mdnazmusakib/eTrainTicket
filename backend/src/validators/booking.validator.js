const { PaymentProvider } = require('@prisma/client');
const { z } = require('zod');

const { MAX_TICKETS_PER_DAY } = require('../config/business');
const { RESULTS } = require('../adapters/payment/testGateway');
const { id, idText, text } = require('./fields');
const {
  coachClass,
  isOtherStation,
  stationCode,
} = require('./travel.validator');

const seat = z.strictObject({ coachId: id, seatNumber: id });

const holdSchema = z
  .strictObject({
    tripId: id,
    from: stationCode,
    to: stationCode,
    class: coachClass,
    seats: z
      .array(seat, 'must be a list of seats')
      .min(1, 'choose at least 1 seat')
      .max(MAX_TICKETS_PER_DAY, `at most ${MAX_TICKETS_PER_DAY} seats`)
      .refine(
        (seats) =>
          new Set(seats.map((s) => `${s.coachId}-${s.seatNumber}`)).size ===
          seats.length,
        'has the same seat twice',
      ),
  })
  .refine(...isOtherStation);

const bookingIdSchema = z.strictObject({ id: idText });

/** "after" = the last booking that the page already has. */
const pastSchema = z.strictObject({ after: idText });

/** Not strict: a request has many other headers. */
const idempotencyKeySchema = z.object({
  'idempotency-key': text().regex(
    /^[\w-]{16,64}$/,
    'must have 16 to 64 letters, digits, - or _',
  ),
});

const paymentSchema = z.strictObject({
  provider: z.enum(PaymentProvider, 'is not a payment company'),
});

const testPaymentSchema = z.strictObject({
  action: z.enum(Object.keys(RESULTS), 'is not a button of this page'),
});

const tripIdSchema = z.strictObject({ tripId: idText });

const seatMapSchema = z
  .strictObject({ from: stationCode, to: stationCode, class: coachClass })
  .refine(...isOtherStation);

module.exports = {
  bookingIdSchema,
  holdSchema,
  idempotencyKeySchema,
  pastSchema,
  paymentSchema,
  seatMapSchema,
  testPaymentSchema,
  tripIdSchema,
};
