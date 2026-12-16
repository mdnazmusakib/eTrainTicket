/**
 * One line of the search: a class with its normal coaches, or with its XTRA
 * coaches. XTRA coaches cost more, so they are not one line (BR-40).
 *
 * @typedef {{ code: string, isExtra: boolean }} ClassLine
 */

/**
 * @param {string} className
 * @param {boolean} isExtra
 * @returns {string} for example "Shovan XTRA"
 */
export function getLineName(className, isExtra) {
  return isExtra ? `${className} XTRA` : className;
}

/** @param {ClassLine} line @returns {string} different for every line of a train */
export function getLineKey({ code, isExtra }) {
  return getLineName(code, isExtra);
}
