import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import Button from '../../components/Button';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { addDays, formatDay, getSaleDays, isOnSale } from '../../lib/dates';
import SearchForm from './SearchForm';
import { toSearchUrl, toTripsPath } from './searchUrls';
import TripCard from './TripCard';
import { useSalesArea } from './useSalesArea';
import { useTravelInfo } from './useTravelInfo';
import PageHeading from '../../components/PageHeading';

function DayButton({ day, children }) {
  const navigate = useNavigate();
  const area = useSalesArea();

  return (
    <Button
      look="quiet"
      disabled={!isOnSale(day.date)}
      onClick={() => navigate(toSearchUrl(day, area))}
    >
      {children}
    </Button>
  );
}

/** Another day with one click, or another search in the form below. */
function SearchTools({ search, info }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        <DayButton day={{ ...search, date: addDays(search.date, -1) }}>
          Previous day
        </DayButton>
        <DayButton day={{ ...search, date: addDays(search.date, 1) }}>
          Next day
        </DayButton>
        <Button
          look="quiet"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          Change search
        </Button>
      </div>
      {/* WHY not only hidden: the form loads its classes, also when nobody sees it. */}
      {isOpen && <SearchForm info={info} initial={search} />}
    </>
  );
}

function Results({ search, info }) {
  const area = useSalesArea();
  const { data, error } = useApi(toTripsPath(search, area), authorizedRequest);
  const classNames = Object.fromEntries(
    info.coachClasses.map(({ code, displayName }) => [code, displayName]),
  );

  if (!data) {
    return <LoadState error={error} />;
  }
  if (data.trips.length === 0) {
    return (
      <p className="mt-4">
        No train runs between these stations on this day. Please try another
        day.
      </p>
    );
  }
  return (
    <ul>
      {data.trips.map((trip) => (
        <TripCard
          key={trip.id}
          trip={trip}
          search={search}
          classNames={classNames}
        />
      ))}
    </ul>
  );
}

/** The results of one search. The whole search is in the URL (R18.1, R18.2). */
export default function SearchPage() {
  const [params] = useSearchParams();
  const { info, error } = useTravelInfo();

  if (!info) {
    return <LoadState error={error} />;
  }

  const search = Object.fromEntries(
    ['from', 'to', 'date', 'class'].map((name) => [
      name,
      params.get(name) ?? '',
    ]),
  );
  const from = info.stations.find(({ code }) => code === search.from);
  const to = info.stations.find(({ code }) => code === search.to);
  const coachClass = info.coachClasses.find(
    ({ code }) => code === search.class,
  );

  // People can change the URL, and the day of an old link may be over.
  if (!from || !to || from === to || !coachClass || !isOnSale(search.date)) {
    return (
      <>
        <PageHeading>Find a train</PageHeading>
        <p role="alert" className="mt-2 font-medium text-danger">
          This search is not complete, or its day is not on sale. Please search
          again.
        </p>
        <SearchForm key={params.toString()} info={info} initial={search} />
      </>
    );
  }

  const { first, last } = getSaleDays();
  return (
    <>
      <PageHeading>
        {from.nameEn} to {to.nameEn}
      </PageHeading>
      <p className="mt-2">
        {formatDay(search.date)}, {coachClass.displayName}
      </p>
      {/* The key closes the form after every new search. */}
      <SearchTools key={params.toString()} info={info} search={search} />
      <p className="mt-2 text-sm text-slate-600">
        Tickets are on sale from {formatDay(first)} to {formatDay(last)}.
      </p>
      <Results search={search} info={info} />
    </>
  );
}
