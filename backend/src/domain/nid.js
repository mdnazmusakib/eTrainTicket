/** An old NID has 13 digits. With the year of birth in front, it has 17. */
const YEAR_DIGITS = 4;
const LENGTH_WITH_YEAR = 17;

/**
 * The same text for the same person, however the NID was typed. The limit of 4
 * tickets counts with it (BR-08).
 *
 * WHY: one person could buy 4 tickets online with 13 digits, and 4 at the counter
 * with 17 digits.
 *
 * @example toPersonKey('19901234567890123') // '1234567890123'
 *
 * @param {string} nid 10, 13 or 17 digits
 * @returns {string}
 */
function toPersonKey(nid) {
  return nid.length === LENGTH_WITH_YEAR ? nid.slice(YEAR_DIGITS) : nid;
}

module.exports = { toPersonKey };
