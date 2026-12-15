import { useParams } from 'react-router';

import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import Timetable from './Timetable';
import TrainSearch from './TrainSearch';

/** Find a train by name or number, and see its route on the same page (R20). */
export default function TrainInfoPage() {
  const { number } = useParams();
  const { data, error } = useApi(
    number ? `/trains/${encodeURIComponent(number)}` : null,
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Train information</h1>
      <p className="mt-2">
        See the full route of a train, with the times at every station.
      </p>
      <TrainSearch />
      {number && !data && <LoadState error={error} />}
      {data && <Timetable train={data.train} />}
    </>
  );
}
