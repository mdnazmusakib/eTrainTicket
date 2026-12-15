const { PaymentProvider } = require('@prisma/client');
const { z } = require('zod');

const { MAX_TICKETS_PER_DAY } = require('../config/business');
const { RESULTS } = require('../adapters/payment/testGateway');
const { text } = require('./fields');
const {
  coachClass,
  isOtherStation,
  stationCode,
} = require('./travel.validator');

// The largest number that fits into an INTEGER column. A larger one would make
// the database fail, and the user would see 500 and not 400.
const MAX_ID = 2_147_483_647;

const id = z.int('must be a whole number').min(1).max(MAX_ID);
const idText = text()
  .regex(/^[1-9]\d{0,9}$/, 'must be a number')
  .refine((value) => Number(value) <= MAX_ID, 'must be a number');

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
