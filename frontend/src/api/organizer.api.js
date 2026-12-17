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

/**
 * A train that runs only for a period (R2.3).
 *
 * @typedef {object} HolidayTrain
 * @property {number} number 901 to 999
 * @property {string} nameEn
 * @property {string} from
 * @property {string} to
 * @property {string} startTime for example "08:30"
 * @property {string} firstDate for example "2026-12-20"
 * @property {string} lastDate
 * @property {boolean} isRemoved only days with passengers still run
 * @property {{ class: string, count: number }[]} coaches
 * @property {string[]} busyDates days with passengers
 */

/**
 * @param {{ copyFrom: number, nameEn: string, nameBn: string, startTime: string, stations: string[], coaches: Record<string, number>, firstDate: string, lastDate: string }} input
 * @returns {Promise<{ number: number, trains: HolidayTrain[] }>}
 */
export function addHolidayTrain(input) {
  return authorizedRequest('/organizer/holiday-trains', {
    method: 'POST',
    body: input,
  });
}

/**
 * @param {number} number
 * @returns {Promise<{ removedDays: number, keptDays: number, trains: HolidayTrain[] }>}
 */
export function removeHolidayTrain(number) {
  return authorizedRequest(`/organizer/holiday-trains/${number}`, {
    method: 'DELETE',
  });
}
