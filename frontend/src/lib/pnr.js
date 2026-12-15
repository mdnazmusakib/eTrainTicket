/**
 * Makes a typed PNR clean: people write small letters, spaces or lines.
 *
 * @param {string} text
 * @returns {string} for example " k7m2x-w9qtb " -> "K7M2XW9QTB"
 */
export function cleanPnr(text) {
  return text.replace(/[\s-]/g, '').toUpperCase();
}

/** The server has the same rule. */
export function isPnr(text) {
  return /^[2-9A-HJ-NP-Z]{10}$/.test(text);
}

/** The page that the QR code opens (BR-26). */
export function toVerifyUrl(pnr) {
  return `/verify-ticket?pnr=${encodeURIComponent(pnr)}`;
}
