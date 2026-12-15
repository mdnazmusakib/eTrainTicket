import { useParams } from 'react-router';

import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';

// The position is the number in our data: 0 = Sunday.
const OFF_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** The timetable and the route of one train (R20.1, R20.2). */
export default function TrainPage() {
  const { number } = useParams();
  const { data, error } = useApi(`/trains/${encodeURIComponent(number)}`);

  if (!data) {
    return (
      <>
        <h1 className="text-2xl font-bold">Train {number}</h1>
        <LoadState error={error} />
      </>
    );
  }

  const { nameEn, nameBn, offDay, stops } = data.train;
  return (
    <>
      <h1 className="text-2xl font-bold">
        {nameEn} ({number})
      </h1>
      <p lang="bn">{nameBn}</p>
      <p className="mt-2">
        {offDay === null
          ? 'Runs every day.'
          : `Does not run on ${OFF_DAYS[offDay]}.`}{' '}
        A time with +1 is on the next day.
      </p>
      {/* On a small phone only the table scrolls, not the whole page. */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full bg-white text-left">
          <caption className="sr-only">All stops in route order</caption>
          <thead className="bg-slate-200">
            <tr>
              {['Station', 'Arrives', 'Leaves', 'km'].map((title) => (
                <th key={title} scope="col" className="px-3 py-2">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stops.map((stop) => (
              <tr key={stop.code} className="border-t border-slate-300">
                <th scope="row" className="px-3 py-2 font-medium">
                  {stop.nameEn}{' '}
                  <span lang="bn" className="font-normal text-slate-600">
                    {stop.nameBn}
                  </span>
                </th>
                <td className="px-3 py-2">{stop.arrival ?? '–'}</td>
                <td className="px-3 py-2">{stop.departure ?? '–'}</td>
                <td className="px-3 py-2">{stop.km}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
