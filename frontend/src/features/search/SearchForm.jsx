import { useId, useState } from 'react';
import { useNavigate } from 'react-router';

import { authorizedRequest } from '../../api/session';
import Button from '../../components/Button';
import Card from '../../components/Card';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';
import { getSaleDays, isOnSale } from '../../lib/dates';
import ClassField from './ClassField';
import { saveRecentSearch } from './savedSearches';
import { toSearchUrl, toTripsPath } from './searchUrls';
import { useSalesArea } from './useSalesArea';

const EMPTY = { from: '', to: '', date: '', class: '' };

/** Finds a station by its English or Bangla name, or its code. */
function findStation(stations, text) {
  const wanted = text.trim().toLowerCase();

  return stations.find(({ code, nameEn, nameBn }) =>
    [code.toLowerCase(), nameEn.toLowerCase(), nameBn].includes(wanted),
  );
}

/**
 * From, To, date and class. It opens the results page.
 *
 * @param {object} props
 * @param {NonNullable<ReturnType<import('./useTravelInfo').useTravelInfo>['info']>} props.info
 * @param {import('./searchUrls').Search} [props.initial] - The search to change.
 */
export default function SearchForm({ info, initial = EMPTY }) {
  const navigate = useNavigate();
  const area = useSalesArea();
  const listId = useId();
  const { stations, coachClasses } = info;
  const nameOf = (code) =>
    stations.find((station) => station.code === code)?.nameEn ?? '';

  const [values, setValues] = useState({
    ...initial,
    from: nameOf(initial.from),
    to: nameOf(initial.to),
  });
  const [isChecked, setIsChecked] = useState(false);
  const setValue = (name, value) => setValues({ ...values, [name]: value });
  const inputProps = (name) => ({
    name,
    value: values[name],
    onChange: (event) => setValue(name, event.target.value),
  });

  const from = findStation(stations, values.from);
  const to = findStation(stations, values.to);
  const isSameStation = Boolean(from) && from === to;
  const isReady =
    Boolean(from && to) && !isSameStation && isOnSale(values.date);
  const { data, error } = useApi(
    isReady
      ? toTripsPath({ from: from.code, to: to.code, date: values.date }, area)
      : null,
    authorizedRequest,
  );

  const stationError = (station) =>
    isChecked && !station
      ? 'Please choose a station from the list.'
      : undefined;
  const { first, last } = getSaleDays();

  function handleSubmit(event) {
    // Without this, the browser sends the form itself and reloads the page.
    event.preventDefault();
    setIsChecked(true);
    const isClassKnown = data?.trips.some(({ classes }) =>
      classes.some(({ code }) => code === values.class),
    );
    if (!isReady || !isClassKnown) {
      return;
    }

    const search = { ...values, from: from.code, to: to.code };
    // The journeys of customers are not the journeys of the staff member.
    if (!area) {
      saveRecentSearch(search);
    }
    navigate(toSearchUrl(search, area));
  }

  return (
    <Card as="form" onSubmit={handleSubmit} className="mt-4">
      {/* The browser shows these names as suggestions while people type. */}
      <datalist id={listId}>
        {stations.map(({ code, nameEn, nameBn }) => (
          <option key={code} value={nameEn} label={nameBn} />
        ))}
      </datalist>
      {/* 1 field in a row on a phone, 2 on a tablet, 4 on a computer. The fields
          have a space above them, so -mt-4 takes it away from the first row. */}
      <div className="-mt-4 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
        <TextField
          label="From"
          list={listId}
          autoComplete="off"
          placeholder="Chattogram or চট্টগ্রাম"
          error={stationError(from)}
          {...inputProps('from')}
        />
        <TextField
          label="To"
          list={listId}
          autoComplete="off"
          placeholder="Dhaka or ঢাকা"
          error={
            isSameStation ? 'Please choose another station.' : stationError(to)
          }
          {...inputProps('to')}
        />
        <TextField
          label="Date"
          type="date"
          min={first}
          max={last}
          hint="Tickets are on sale for today and the next 10 days."
          {...inputProps('date')}
        />
        <ClassField
          isReady={isReady}
          trips={data?.trips}
          error={error}
          coachClasses={coachClasses}
          value={values.class}
          onChange={(code) => setValue('class', code)}
        />
      </div>
      <Button type="submit" className="mt-6 w-full sm:w-auto">
        Search trains
      </Button>
    </Card>
  );
}
