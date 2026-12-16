const { z } = require('zod');

const { seatChoice, standingChoice } = require('./booking.validator');
const { idText, name, nid, phone } = require('./fields');
const { pnrSchema } = require('./ticket.validator');
const { isOtherStation } = require('./travel.validator');

/** The seats, and the customer who stands at the counter (R1.9). */
const saleSchema = z
  .strictObject({ ...seatChoice, name, phone, nid })
  .refine(...isOtherStation);

const standingSaleSchema = z
  .strictObject({ ...standingChoice, name, phone, nid })
  .refine(...isOtherStation);

/** Both prove that the ticket belongs to the customer (BR-39). */
const counterTicketSchema = pnrSchema.extend({ nid });

/** refundPaisa = the amount that the staff member has seen on the page. */
const counterCancelSchema = counterTicketSchema.extend({
  refundPaisa: z.int('must be a whole number').min(0, 'must not be below 0'),
});

const saleIdSchema = z.strictObject({ id: idText });

module.exports = {
  counterCancelSchema,
  counterTicketSchema,
  saleIdSchema,
  saleSchema,
  standingSaleSchema,
};
