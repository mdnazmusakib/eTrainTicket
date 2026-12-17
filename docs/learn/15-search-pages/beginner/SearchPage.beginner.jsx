// BEGINNER VERSION of frontend/src/features/search/SearchPage.jsx (P3 subtask 2).
// Only for learning: it is not used by the app. The final version replaces it.
// It works for a normal search, but it breaks for old links, errors and slow answers.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import LoadState from '../../components/LoadState';
import SearchForm from './SearchForm';
import { useTravelInfo } from './useTravelInfo';

export default function SearchPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { info, error } = useTravelInfo();
  const [trips, setTrips] = useState(null);

  const from = params.get('from');
  const to = params.get('to');
  const date = params.get('date');
  const chosenClass = params.get('class');

  useEffect(() => {
    fetch('/api/trips?from=' + from + '&to=' + to + '&date=' + date)
      .then((response) => response.json())
      .then((data) => setTrips(data.trips));
  }, [from, to, date]);

  function goToDay(change) {
    const day = new Date(date);
    day.setDate(day.getDate() + change);
    const newDate = day.toISOString().slice(0, 10);
    navigate(
      `/search?from=${from}&to=${to}&date=${newDate}&class=${chosenClass}`,
    );
  }

  if (!info || !trips) {
    return <LoadState error={error} />;
  }

  const fromName = info.stations.find((s) => s.code === from).nameEn;
  const toName = info.stations.find((s) => s.code === to).nameEn;

  return (
    <>
      <h1 className="text-2xl font-bold">
        {fromName} to {toName}
      </h1>
      <p>{date}</p>
      <button onClick={() => goToDay(-1)}>Previous day</button>
      <button onClick={() => goToDay(1)}>Next day</button>
      <details>
        <summary>Change search</summary>
        <SearchForm
          info={info}
          initial={{ from, to, date, class: chosenClass }}
        />
      </details>
      <ul>
        {trips.map((trip) => (
          <li key={trip.id} className="mt-4 border bg-white p-4">
            <h2>
              <Link to={`/trains/${trip.train.number}`}>
                {trip.train.nameEn} ({trip.train.number})
              </Link>
            </h2>
            <p>
              {new Date(trip.departureAt).toLocaleTimeString()} -{' '}
              {new Date(trip.arrivalAt).toLocaleTimeString()}
            </p>
            {!trip.classes.some((c) => c.code === chosenClass) && (
              <p>This class is not on this train</p>
            )}
            {trip.classes.every((c) => c.freeSeats === 0) && (
              <p>No seats available</p>
            )}
            <ul>
              {trip.classes.map((c) => (
                <li key={c.code}>
                  {info.coachClasses.find((k) => k.code === c.code).displayName}{' '}
                  ৳{c.farePaisa / 100} {c.freeSeats} seats free
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}
