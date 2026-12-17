import { Link } from 'react-router';

import { authorizedRequest } from '../../api/session';
import { useApi } from '../../hooks/useApi';
import { formatDay, getSaleDays, isOnSale } from '../../lib/dates';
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
      <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-line bg-white">
        {searches.map((search) => {
          // The day of an old search may be over. Then it opens with today.
          const date = isOnSale(search.date)
            ? search.date
            : getSaleDays().first;

          return (
            <li key={`${search.from}-${search.to}`}>
              <Link
                to={toSearchUrl({ ...search, date })}
                className="flex min-h-11 items-center px-4 py-2 text-brand underline hover:bg-emerald-50 sm:px-6"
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

/** The last 5 searches of the account (R18.3). */
export default function RecentSearches({ info }) {
  const { data } = useApi('/recent-searches', authorizedRequest);

  // Without an answer there is simply no list. The search form still works.
  return <SearchList searches={data?.searches ?? []} info={info} />;
}
