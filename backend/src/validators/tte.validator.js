const { z } = require('zod');

const { id, idText } = require('./fields');

const coachIdSchema = z.strictObject({ tripId: idText, coachId: idText });

/** Which stop the train has reached. 0 = it has left its first station. */
const arrivalSchema = z.strictObject({
  stopIndex: z.int('must be a whole number').min(0).max(1_000),
});

const onBoardSchema = z.strictObject({ bookingId: id });

module.exports = { arrivalSchema, coachIdSchema, onBoardSchema };
