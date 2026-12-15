import { Link } from 'react-router';

import { authorizedRequest } from '../../api/session';
import { useAuth } from '../../context/AuthContext';
import { useApi } from '../../hooks/useApi';
import { formatDay, getSaleDays, isOnSale } from '../../lib/dates';
import { readGuestSearches } from './savedSearches';
import { toSearchUrl } from './searchUrls';

function SearchList({ searches, info }) {
  const nameOf = (code) =>
    info.stations.find((station) => station.code === code)?.nameEn ?? code;
  const classNameOf = (code) =>
    info.coachClasses.find((item) => item.code === code)?.displayName ?? code;

  if (searches.length === 0) {
    return null;
  }
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold">Your last searches</h2>
      <ul>
        {searches.map((search) => {
          // The day of an old search may be over. Then it opens with today.
          const date = isOnSale(search.date)
            ? search.date
            : getSaleDays().first;

          return (
            <li key={`${search.from}-${search.to}`} className="mt-2">
              <Link
                to={toSearchUrl({ ...search, date })}
                className="text-emerald-800 underline"
              >
                {nameOf(search.from)} to {nameOf(search.to)}, {formatDay(date)},{' '}
                {classNameOf(search.class)}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AccountSearches({ info }) {
  const { data } = useApi('/recent-searches', authorizedRequest);

  // Without an answer there is simply no list. The search form still works.
  return <SearchList searches={data?.searches ?? []} info={info} />;
}

/** The last 5 searches: of the account, or of this browser for guests (R18.3). */
export default function RecentSearches({ info }) {
  const { status, user } = useAuth();

  if (status === 'loading') {
    return null;
  }
  if (status === 'guest') {
    return <SearchList searches={readGuestSearches()} info={info} />;
  }
  // The key makes React start again for another user, so lists never mix.
  return <AccountSearches key={user.id} info={info} />;
}
