/**
 * Every function takes the sales area as the last value: '' for passengers, and
 * '/counter' for counter staff (see useSalesArea).
 *
 * @typedef {object} Search
 * @property {string} from station code
 * @property {string} to
 * @property {string} date for example "2026-12-20"
 * @property {string} class coach class code
 */

/**
 * The results page. WHY the search is in the URL: people can reload, go back,
 * and send the link to a friend.
 *
 * @param {Search} search
 * @param {string} [area]
 */
export function toSearchUrl(search, area = '') {
  return `${area}/search?${new URLSearchParams(search)}`;
}

/**
 * The page where people choose their seats.
 *
 * @param {number} tripId
 * @param {{ from: string, to: string, class: string, isExtra?: boolean }} journey isExtra = its XTRA coaches
 * @param {string} [area]
 */
export function toSeatsUrl(
  tripId,
  { from, to, class: classCode, isExtra },
  area = '',
) {
  const params = new URLSearchParams({ from, to, class: classCode });
  if (isExtra) {
    params.set('xtra', 'true');
  }

  return `${area}/trips/${tripId}/seats?${params}`;
}

/**
 * The page for a ticket without a seat (R12).
 *
 * @param {number} tripId
 * @param {{ from: string, to: string }} journey
 * @param {string} [area]
 */
export function toStandingUrl(tripId, { from, to }, area = '') {
  return `${area}/trips/${tripId}/standing?${new URLSearchParams({ from, to })}`;
}

/**
 * The same search for the backend. It answers with all classes.
 *
 * @param {Omit<Search, 'class'>} search
 * @param {string} [area]
 */
export function toTripsPath({ from, to, date }, area = '') {
  return `${area}/trips?${new URLSearchParams({ from, to, date })}`;
}
