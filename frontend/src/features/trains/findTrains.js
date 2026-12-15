/** @typedef {{ number: number, nameEn: string, nameBn: string }} Train */

/**
 * Finds trains by number or by a part of the name, in English or Bangla.
 *
 * @param {Train[]} trains
 * @param {string} text what the user has typed
 * @returns {Train[]} The train with exactly this number or name comes alone.
 */
export function findTrains(trains, text) {
  const wanted = text.trim().toLowerCase();
  if (!wanted) {
    return [];
  }

  const exact = trains.filter(({ number, nameEn, nameBn }) =>
    [String(number), nameEn.toLowerCase(), nameBn].includes(wanted),
  );
  if (exact.length > 0) {
    return exact;
  }
  return trains.filter(
    ({ number, nameEn, nameBn }) =>
      String(number).startsWith(wanted) ||
      nameEn.toLowerCase().includes(wanted) ||
      nameBn.includes(wanted),
  );
}
