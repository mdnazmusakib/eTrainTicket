/** Stars -> what they mean. */
export const STAR_TEXT = {
  1: 'Very bad',
  2: 'Bad',
  3: 'OK',
  4: 'Good',
  5: 'Very good',
};

/** @param {number} count @returns {string} for example "1 star" or "4 stars" */
export function countStars(count) {
  return `${count} star${count === 1 ? '' : 's'}`;
}
