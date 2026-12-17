const { z } = require('zod');

const { MAX_TICKETS_PER_DAY, STANDING } = require('../config/business');
const { RESULTS } = require('../adapters/payment/testGateway');
const { codeSchema } = require('./auth.validator');
const { id, idText, text } = require('./fields');
const {
  coachClass,
  isOtherStation,
  stationCode,
} = require('./travel.validator');

const seat = z.strictObject({ coachId: id, seatNumber: id });

const journeyChoice = { tripId: id, from: stationCode, to: stationCode };

/** One standing ticket (R12.1). WHY the class, when only one is right: then a wrong class gets a clear answer. */
const standingChoice = {
  ...journeyChoice,
  class: z.literal(
    STANDING.CLASS_CODE,
    `must be ${STANDING.CLASS_CODE}: other classes have no standing tickets`,
  ),
};

/** Which seats, and on which journey. For the website and for the counter. */
const seatChoice = {
  ...journeyChoice,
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
};

const holdSchema = z.strictObject(seatChoice).refine(...isOtherStation);

const standingSchema = z.strictObject(standingChoice).refine(...isOtherStation);

/** refundPaisa = the amount that the user has seen on the page. */
const cancelSchema = codeSchema.extend({
  refundPaisa: z.int('must be a whole number').min(0, 'must not be below 0'),
});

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
  // Not CASH: only the counter takes it.
  provider: z.enum(
    ['TEST', 'SSLCOMMERZ', 'SHURJOPAY'],
    'is not a payment company',
  ),
});

/**
 * The number of a payment, in the addresses without a login. An unknown one gets
 * its answer later: 404, or "My bookings".
 */
const paymentNumberSchema = z.object({ tranId: text().max(100) });

const testPaymentSchema = z.strictObject({
  action: z.enum(Object.keys(RESULTS), 'is not a button of this page'),
});

const tripIdSchema = z.strictObject({ tripId: idText });

const seatMapSchema = z
  .strictObject({
    from: stationCode,
    to: stationCode,
    class: coachClass,
    // Only for the XTRA coaches of the class. An address has texts, no booleans.
    xtra: z.literal('true', 'must be true, or not there').optional(),
  })
  .refine(...isOtherStation);

module.exports = {
  bookingIdSchema,
  cancelSchema,
  holdSchema,
  idempotencyKeySchema,
  pastSchema,
  paymentSchema,
  paymentNumberSchema,
  seatChoice,
  seatMapSchema,
  standingChoice,
  standingSchema,
  testPaymentSchema,
  tripIdSchema,
};
