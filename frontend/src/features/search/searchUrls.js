/**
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
 */
export function toSearchUrl(search) {
  return `/search?${new URLSearchParams(search)}`;
}

/**
 * The same search for the backend. It answers with all classes.
 *
 * @param {Omit<Search, 'class'>} search
 */
export function toTripsPath({ from, to, date }) {
  return `/trips?${new URLSearchParams({ from, to, date })}`;
}
