import { authorizedRequest } from '../../api/session';

/**
 * Saves a search in the account, for next time (R18.3). It never throws: the list
 * is only a help, so a problem here must not stop the search.
 *
 * @param {import('./searchUrls').Search} search
 */
export function saveRecentSearch(search) {
  authorizedRequest('/recent-searches', {
    method: 'POST',
    body: search,
  }).catch(() => {});
}
