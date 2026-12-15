/** @param {number} seconds @returns {string} for example 65 -> "1:05" */
export function formatMinutes(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
