import { useState } from 'react';

import { addHolidayTrain } from '../../api/organizer.api';
import { authorizedRequest } from '../../api/session';
import FormCard from '../../components/FormCard';
import LoadState from '../../components/LoadState';
import SelectField from '../../components/SelectField';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { getSaleDays } from '../../lib/dates';

const FIRST_HOLIDAY_NUMBER = 901;
const MAX_COACHES = 21;
/** Only night trains may have them (BR-16). */
const BERTH_CLASSES = ['AC_B', 'F_BERTH'];

/** "00:50+1" -> "00:50", as a time field needs it. */
const withoutDay = (time) => time.split('+')[0];

function toPreviewPath(copyFrom, startTime, stations) {
  if (stations.length < 2 || !startTime) {
    return null;
  }
  const query = new URLSearchParams({ copyFrom, startTime, stations });

  return `/organizer/holiday-trains/preview?${query}`;
}

/** The stations of the copied train, with their new times. */
function StationList({ stops, removed, newStops, error, onChange }) {
  const newStopByCode = new Map(newStops?.map((stop) => [stop.code, stop]));

  return (
    <fieldset className="mt-4">
      <legend className="font-medium">Stations and new times</legend>
      <p className="mt-1 text-sm text-slate-600">
        Take away the stations where this train does not stop.
      </p>
      <ul className="mt-2 divide-y divide-slate-200 rounded-md border border-line">
        {stops.map(({ code, nameEn }) => {
          const time = newStopByCode.get(code);
          const isKept = !removed.includes(code);

          return (
            <li key={code}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  checked={isKept}
                  onChange={() =>
                    onChange(
                      isKept
                        ? [...removed, code]
                        : removed.filter((one) => one !== code),
                    )
                  }
                  className="size-5 shrink-0 accent-brand"
                />
                <span className={isKept ? 'flex-1' : 'flex-1 text-slate-500'}>
                  {nameEn}
                </span>
                <span className="text-sm tabular-nums">
                  {isKept ? (time?.departure ?? time?.arrival) : 'No stop'}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </fieldset>
  );
}

function CoachFields({ coachClasses, isNight, error }) {
  return (
    <fieldset className="mt-6">
      <legend className="font-medium">Coaches</legend>
      <p className="mt-1 text-sm text-slate-600">
        1 to {MAX_COACHES} coaches, all classes together.
      </p>
      <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
        {coachClasses.map(({ code, displayName }) => {
          const isForbidden = BERTH_CLASSES.includes(code) && !isNight;

          return (
            <TextField
              // The key empties the field when it is not allowed any more.
              key={`${code} ${isForbidden}`}
              label={displayName}
              name={code}
              type="number"
              min={0}
              max={MAX_COACHES}
              defaultValue={0}
              disabled={isForbidden}
              hint={isForbidden ? 'Only at night' : undefined}
            />
          );
        })}
      </div>
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </fieldset>
  );
}

/** The fields after the organizer has chosen a train to copy. */
function HolidayFields({ train, coachClasses, onAdded }) {
  const [removed, setRemoved] = useState([]);
  // null = the organizer has not changed it, so it is the time of the old train.
  const [chosenTime, setChosenTime] = useState(null);

  const kept = train.stops.filter(({ code }) => !removed.includes(code));
  const stations = kept.map(({ code }) => code);
  const oldTime = kept.find(({ departure }) => departure)?.departure;
  const startTime = chosenTime ?? (oldTime ? withoutDay(oldTime) : '');
  const { data: preview, error: previewError } = useApi(
    toPreviewPath(train.number, startTime, stations),
    authorizedRequest,
  );

  const form = useSubmit(async (values) => {
    const { nameEn, nameBn, firstDate, lastDate } = values;
    const coaches = coachClasses
      // A field that is not allowed is not in the values.
      .filter(({ code }) => values[code])
      .map(({ code }) => [code, Number(values[code])]);

    onAdded(
      await addHolidayTrain({
        copyFrom: train.number,
        nameEn,
        nameBn,
        startTime,
        stations,
        coaches: Object.fromEntries(coaches),
        firstDate,
        lastDate,
      }),
    );
  });
  const { fieldErrors } = form;
  const { first: today } = getSaleDays();

  return (
    <SubmitForm form={form} button="Create holiday train">
      <div className="grid gap-x-4 sm:grid-cols-2">
        <TextField
          label="Name in English"
          name="nameEn"
          maxLength={40}
          hint="For example Eid Special"
          error={fieldErrors.nameEn}
        />
        <TextField
          label="Name in Bangla"
          name="nameBn"
          lang="bn"
          maxLength={40}
          hint="For example ঈদ স্পেশাল"
          error={fieldErrors.nameBn}
        />
      </div>
      <TextField
        label="Start time"
        type="time"
        value={startTime}
        onChange={(event) => setChosenTime(event.target.value)}
        hint="At the first station. All other times move too."
        error={fieldErrors.startTime}
      />
      <StationList
        stops={train.stops}
        removed={removed}
        newStops={preview?.stops}
        error={
          stations.length < 2
            ? 'Please keep at least 2 stations.'
            : (fieldErrors.stations ?? previewError?.message)
        }
        onChange={setRemoved}
      />
      <CoachFields
        coachClasses={coachClasses}
        isNight={preview?.isNight ?? false}
        error={fieldErrors.coaches}
      />
      <div className="grid gap-x-4 sm:grid-cols-2">
        <TextField
          label="First day"
          name="firstDate"
          type="date"
          min={today}
          error={fieldErrors.firstDate}
        />
        <TextField
          label="Last day"
          name="lastDate"
          type="date"
          min={today}
          hint="For one day, choose the same day. At most 30 days."
          error={fieldErrors.lastDate}
        />
      </div>
    </SubmitForm>
  );
}

/**
 * The organizer copies a normal train and changes it.
 *
 * @param {object} props
 * @param {{ code: string, displayName: string }[]} props.coachClasses
 * @param {(answer: { number: number, trains: import('../../api/organizer.api').HolidayTrain[] }) => void} props.onAdded
 */
export default function HolidayTrainForm({ coachClasses, onAdded }) {
  const [copyFrom, setCopyFrom] = useState('');
  const { data: list, error: listError } = useApi('/trains');
  const { data, error } = useApi(copyFrom ? `/trains/${copyFrom}` : null);

  if (!list) {
    return <LoadState error={listError} />;
  }
  return (
    <FormCard as="section" className="mt-4">
      <SelectField
        label="Copy the route of"
        value={copyFrom}
        onChange={(event) => setCopyFrom(event.target.value)}
      >
        <option value="">Choose a train</option>
        {list.trains
          .filter(({ number }) => number < FIRST_HOLIDAY_NUMBER)
          .map(({ number, nameEn }) => (
            <option key={number} value={number}>
              {number} {nameEn}
            </option>
          ))}
      </SelectField>
      {copyFrom && !data && <LoadState error={error} />}
      {data && (
        // The key starts everything again for another train.
        <HolidayFields
          key={copyFrom}
          train={data.train}
          coachClasses={coachClasses}
          onAdded={(answer) => {
            setCopyFrom('');
            onAdded(answer);
          }}
        />
      )}
    </FormCard>
  );
}
