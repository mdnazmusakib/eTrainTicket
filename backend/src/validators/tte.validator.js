const { z } = require('zod');

const { id, idText, nid } = require('./fields');
const { pnrSchema } = require('./ticket.validator');

const coachIdSchema = z.strictObject({ tripId: idText, coachId: idText });

const passengerIdSchema = z.strictObject({ tripId: idText, bookingId: idText });

/** The passenger shows the ticket (PNR), or only the ID card (NID). */
const findTicketSchema = z.union([pnrSchema, z.strictObject({ nid })]);

/** The seat is the choice of the TTE. */
const onBoardSchema = z.strictObject({
  bookingId: id,
  coachId: id,
  seatNumber: id,
});

module.exports = {
  coachIdSchema,
  findTicketSchema,
  onBoardSchema,
  passengerIdSchema,
};
