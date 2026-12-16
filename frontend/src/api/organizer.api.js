import { authorizedRequest } from './session';

/**
 * XTRA coaches of one train for a period (R25.1).
 *
 * @typedef {object} ExtraCoachPlan
 * @property {number} id
 * @property {{ number: number, nameEn: string }} train
 * @property {string} class
 * @property {number} coachCount
 * @property {string} firstDate for example "2026-12-20"
 * @property {string} lastDate
 * @property {boolean} isRemoved only days with passengers still have the coaches
 * @property {string[]} codes for example ["XTRA-KA"]
 * @property {string[]} busyDates days with passengers
 */

/**
 * @param {{ trainNumber: number, class: string, coachCount: number, firstDate: string, lastDate: string }} input
 * @returns {Promise<{ plans: ExtraCoachPlan[] }>}
 */
export function addExtraCoaches(input) {
  return authorizedRequest('/organizer/extra-coaches', {
    method: 'POST',
    body: input,
  });
}

/**
 * @param {number} id
 * @returns {Promise<{ removedCoaches: number, keptCoaches: number, plans: ExtraCoachPlan[] }>}
 */
export function removeExtraCoaches(id) {
  return authorizedRequest(`/organizer/extra-coaches/${id}`, {
    method: 'DELETE',
  });
}
