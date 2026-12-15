const { randomBytes } = require('node:crypto');

// 32 signs, without 0 and O, 1 and I, because people read and type the PNR.
const SIGNS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const PNR_LENGTH = 10;

/** The database has the same rule ("Booking_pnr_check"). */
const PNR_PATTERN = new RegExp(`^[${SIGNS}]{${PNR_LENGTH}}$`);

/**
 * Creates the secret number of a ticket (R19.3, BR-26).
 *
 * WHY not Math.random() or the booking id: people could guess them, and then
 * print false tickets. Here are 32^10 numbers, more than a thousand million million.
 *
 * WHY 32 signs: a byte has 256 values, and 256 / 32 has no rest. So every sign
 * comes equally often.
 *
 * @returns {string} for example "K7M2XW9QTB"
 */
function createPnr() {
  return Array.from(
    randomBytes(PNR_LENGTH),
    (byte) => SIGNS[byte % SIGNS.length],
  ).join('');
}

module.exports = { PNR_PATTERN, createPnr };
