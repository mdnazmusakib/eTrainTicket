import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { addDays, formatDay, getSaleDays, isOnSale } from '../../lib/dates';
import SearchForm from './SearchForm';
import { toSearchUrl, toTripsPath } from './searchUrls';
import TripCard from './TripCard';
import { useTravelInfo } from './useTravelInfo';

function DayButton({ day, children }) {
  const navigate = useNavigate();

  return (
    <button
      disabled={!isOnSale(day.date)}
      onClick={() => navigate(toSearchUrl(day))}
      className="cursor-pointer rounded-md border border-emerald-800 bg-white px-3 py-1 text-emerald-800 disabled:cursor-not-allowed disabled:border-slate-400 disabled:text-slate-500"
    >
      {children}
    </button>
  );
}

function ChangeSearch({ search, info }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="mt-4">
      <button
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="cursor-pointer font-medium text-emerald-800 underline"
      >
        Change search
      </button>
      {/* WHY not only hidden: the form loads its classes, also when nobody sees it. */}
      {isOpen && <SearchForm info={info} initial={search} />}
    </div>
  );
}

function Results({ search, info }) {
  const { data, error } = useApi(toTripsPath(search), authorizedRequest);
  const navigate = useNavigate();
  // Only one open layout: the page stays short.
  const [openTripId, setOpenTripId] = useState(null);

  function chooseClass(tripId, code) {
    setOpenTripId(tripId);
    // WHY replace: the back button should leave this search, and not go through
    // every class that people have looked at.
    navigate(toSearchUrl({ ...search, class: code }), { replace: true });
  }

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
          day={search.date}
          chosenClass={search.class}
          classNames={classNames}
          isOpen={trip.id === openTripId}
          onToggle={() =>
            setOpenTripId(trip.id === openTripId ? null : trip.id)
          }
          onChooseClass={(code) => chooseClass(trip.id, code)}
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
        <h1 className="text-2xl font-bold">Find a train</h1>
        <p role="alert" className="mt-2">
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
      <h1 className="text-2xl font-bold">
        {from.nameEn} to {to.nameEn}
      </h1>
      <p className="mt-2">
        {formatDay(search.date)}, {coachClass.displayName}
      </p>
      <div className="mt-4 flex gap-2">
        <DayButton day={{ ...search, date: addDays(search.date, -1) }}>
          Previous day
        </DayButton>
        <DayButton day={{ ...search, date: addDays(search.date, 1) }}>
          Next day
        </DayButton>
      </div>
      <p className="mt-2 text-sm text-slate-600">
        Tickets are on sale from {formatDay(first)} to {formatDay(last)}.
      </p>
      {/* The key closes the form after every new search. */}
      <ChangeSearch key={params.toString()} info={info} search={search} />
      <Results search={search} info={info} />
    </>
  );
}
