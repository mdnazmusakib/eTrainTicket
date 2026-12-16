import { useState } from 'react';

import { removeHolidayTrain } from '../../api/organizer.api';
import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import { useApi } from '../../hooks/useApi';
import { formatPeriod } from '../../lib/dates';
import { useTravelInfo } from '../search/useTravelInfo';
import HolidayTrainForm from './HolidayTrainForm';
import RemovableCard from './RemovableCard';

const countDays = (count) => `${count} day${count === 1 ? '' : 's'}`;

/** The result of a removal, in words. */
function getRemovalText(number, { removedDays, keptDays }) {
  if (keptDays === 0) {
    return `Holiday train ${number} is removed.`;
  }
  return `${countDays(removedDays)} removed. ${countDays(keptDays)} with passengers ${keptDays === 1 ? 'stays' : 'stay'}. You can cancel ${keptDays === 1 ? 'it' : 'them'} on the page "Trips".`;
}

function TrainCard({ train, classNames, onRemoved }) {
  const { number, nameEn, from, to, startTime, coaches } = train;

  return (
    <RemovableCard
      title={`${nameEn} (${number})`}
      removeLabel={`Remove holiday train ${number}`}
      onRemove={async () => onRemoved(await removeHolidayTrain(number))}
      busyDates={train.busyDates}
      removedText={
        train.isRemoved && 'Removed. It runs only on days with passengers.'
      }
    >
      <p className="mt-1">
        {from} to {to}, starts at {startTime}
      </p>
      <p className="mt-1">{formatPeriod(train.firstDate, train.lastDate)}</p>
      <p className="mt-1 text-sm text-slate-700">
        Coaches:{' '}
        {coaches
          .map(({ class: code, count }) => `${count} ${classNames[code]}`)
          .join(', ')}
      </p>
    </RemovableCard>
  );
}

/** The organizer creates trains for a holiday, and removes them (R2.3). */
export default function HolidayTrainsPage() {
  const { info, error: infoError } = useTravelInfo();
  const { data, error, reload } = useApi(
    '/organizer/holiday-trains',
    authorizedRequest,
  );
  // Every change answers with the new list, so there is no second question.
  const [changed, setChanged] = useState(null);
  const [message, setMessage] = useState(null);

  if (!info || !data) {
    return <LoadState error={infoError ?? error} onRetry={error && reload} />;
  }
  const trains = changed ?? data.trains;
  const classNames = Object.fromEntries(
    info.coachClasses.map(({ code, displayName }) => [code, displayName]),
  );

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>Holiday trains</PageHeading>
      <p className="mt-2">
        Create a new train for a holiday. It gets its own number. A seat costs
        20% more in Shovan and Shovan Chair, and 30% more in all other classes.
        These tickets are not refundable.
      </p>
      <HolidayTrainForm
        coachClasses={info.coachClasses}
        onAdded={(answer) => {
          setMessage(`Holiday train ${answer.number} is created.`);
          setChanged(answer.trains);
        }}
      />
      <h2 className="mt-8 text-lg font-bold">Now and later</h2>
      {message && (
        <p role="status" className="mt-2 font-medium text-emerald-800">
          {message}
        </p>
      )}
      {trains.length === 0 ? (
        <p className="mt-2">There are no holiday trains.</p>
      ) : (
        <ul>
          {trains.map((train) => (
            <TrainCard
              key={train.number}
              train={train}
              classNames={classNames}
              onRemoved={(answer) => {
                setMessage(getRemovalText(train.number, answer));
                setChanged(answer.trains);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
