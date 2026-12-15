import { authorizedRequest } from '../../api/session';

/** @typedef {import('./searchUrls').Search} Search */

const KEY = 'recentSearches';
const MAX_SEARCHES = 5;

const isSearch = (value) =>
  ['from', 'to', 'date', 'class'].every(
    (field) => typeof value?.[field] === 'string',
  );

/**
 * The last searches of a guest. They stay in this browser (BR-35).
 *
 * @returns {Search[]} newest first
 */
export function readGuestSearches() {
  try {
    // People and other scripts can change this text, so it may be anything.
    return JSON.parse(localStorage.getItem(KEY)).filter(isSearch);
  } catch {
    return [];
  }
}

/** @param {Search} search */
function saveGuestSearch(search) {
  const others = readGuestSearches().filter(
    ({ from, to }) => from !== search.from || to !== search.to,
  );
  const searches = [search, ...others].slice(0, MAX_SEARCHES);
  try {
    localStorage.setItem(KEY, JSON.stringify(searches));
  } catch {
    // Some browsers allow no storage. The search works without it.
  }
}

/**
 * Saves a search for next time. It never throws: the list is only a help, so a
 * problem here must not stop the search.
 *
 * @param {'loading' | 'guest' | 'loggedIn'} status
 * @param {Search} search
 */
export function saveRecentSearch(status, search) {
  if (status === 'guest') {
    saveGuestSearch(search);
  }
  if (status === 'loggedIn') {
    authorizedRequest('/recent-searches', {
      method: 'POST',
      body: search,
    }).catch(() => {});
  }
}
