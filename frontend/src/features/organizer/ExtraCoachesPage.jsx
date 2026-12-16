import { useId, useState } from 'react';

import { toMessage } from '../../api/errorMessage';
import { addExtraCoaches, removeExtraCoaches } from '../../api/organizer.api';
import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { formatDay, toDhakaDay } from '../../lib/dates';
import { useTravelInfo } from '../search/useTravelInfo';

const CARD = 'mt-4 rounded-lg border border-slate-300 bg-white p-4';
const COUNTS = [1, 2, 3, 4, 5];

const countCoaches = (count) => `${count} coach${count === 1 ? '' : 'es'}`;

function SelectField({ label, error, children, ...selectProps }) {
  const id = useId();

  return (
    <div className="mt-4">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <select
        id={id}
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-note` : undefined}
        className={`mt-1 min-h-11 w-full rounded-md border bg-white px-3 py-2 ${error ? 'border-red-700' : 'border-slate-500'}`}
        {...selectProps}
      >
        {children}
      </select>
      {error && (
        <p id={`${id}-note`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function AddForm({ coachClasses, onAdded }) {
  const form = useSubmit(async (values, formElement) => {
    const { plans } = await addExtraCoaches({
      ...values,
      trainNumber: Number(values.trainNumber),
      coachCount: Number(values.coachCount),
    });
    formElement.reset();
    onAdded(plans);
  });
  const { fieldErrors } = form;
  const today = toDhakaDay(new Date());

  return (
    <section className={`${CARD} pt-2`}>
      <SubmitForm
        form={form}
        button="Add XTRA coaches"
        doneText="The XTRA coaches are added."
      >
        <TextField
          label="Train number"
          name="trainNumber"
          inputMode="numeric"
          pattern="[1-9][0-9]{0,4}"
          title="A train number, for example 701"
          error={fieldErrors.trainNumber}
        />
        <div className="grid gap-x-4 sm:grid-cols-2">
          <SelectField label="Class" name="class" error={fieldErrors.class}>
            <option value="">Choose a class</option>
            {coachClasses.map(({ code, displayName }) => (
              <option key={code} value={code}>
                {displayName}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Number of coaches"
            name="coachCount"
            error={fieldErrors.coachCount}
          >
            {COUNTS.map((count) => (
              <option key={count}>{count}</option>
            ))}
          </SelectField>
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
    </section>
  );
}

/** The result of a removal, in words. */
function getRemovalText({ removedCoaches, keptCoaches }) {
  if (keptCoaches === 0) {
    return 'The XTRA coaches are removed.';
  }
  return `${countCoaches(removedCoaches)} removed. ${countCoaches(keptCoaches)} with passengers ${keptCoaches === 1 ? 'stays' : 'stay'} on the train.`;
}

function PlanCard({ plan, className, onRemoved }) {
  const [error, setError] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const { id, train, coachCount, firstDate, lastDate, codes, busyDates } = plan;

  async function remove() {
    setError(null);
    setIsSending(true);
    try {
      onRemoved(await removeExtraCoaches(id));
    } catch (caught) {
      setError(caught);
    } finally {
      // The card stays when a coach has passengers.
      setIsSending(false);
    }
  }

  return (
    <li className={CARD}>
      <h3 className="font-bold">
        {train.nameEn} ({train.number})
      </h3>
      <p className="mt-1">
        {className}, {countCoaches(coachCount)}
        {codes.length > 0 && `: ${codes.join(', ')}`}
      </p>
      <p className="mt-1">
        {formatDay(firstDate)}
        {lastDate !== firstDate && ` to ${formatDay(lastDate)}`}
      </p>
      {busyDates.length > 0 && (
        <p className="mt-1 text-sm text-slate-700">
          Days with passengers: {busyDates.map(formatDay).join(', ')}
        </p>
      )}
      {plan.isRemoved && (
        <p className="mt-1 text-sm font-medium text-amber-900">
          Removed. Only coaches with passengers are still on the train.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 font-medium text-red-700">
          {toMessage(error)}
        </p>
      )}
      <button
        type="button"
        disabled={isSending}
        onClick={remove}
        aria-label={`Remove XTRA coaches of train ${train.number}, ${className}, ${formatDay(firstDate)}`}
        className="mt-3 min-h-11 cursor-pointer rounded-md border border-red-700 bg-white px-6 py-2 font-medium text-red-700 hover:bg-red-50 disabled:cursor-default disabled:opacity-60"
      >
        {isSending ? 'Please wait...' : 'Remove'}
      </button>
    </li>
  );
}

/** The organizer adds coaches to a train for a period, and removes them (R25.1). */
export default function ExtraCoachesPage() {
  const { info, error: infoError } = useTravelInfo();
  const { data, error, reload } = useApi(
    '/organizer/extra-coaches',
    authorizedRequest,
  );
  // Every change answers with the new list, so there is no second question.
  const [changed, setChanged] = useState(null);
  const [message, setMessage] = useState(null);

  if (!info || !data) {
    return <LoadState error={infoError ?? error} onRetry={error && reload} />;
  }
  const plans = changed ?? data.plans;
  const nameOf = (code) =>
    info.coachClasses.find((one) => one.code === code)?.displayName ?? code;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>XTRA coaches</PageHeading>
      <p className="mt-2">
        Add coaches to a train when there are many passengers. A seat costs 20%
        more in Shovan and Shovan Chair, and 30% more in all other classes.
        These tickets are not refundable.
      </p>
      <AddForm
        coachClasses={info.coachClasses}
        onAdded={(newPlans) => {
          setMessage(null);
          setChanged(newPlans);
        }}
      />
      <h2 className="mt-8 text-lg font-bold">Now and later</h2>
      {message && (
        <p role="status" className="mt-2 font-medium text-emerald-800">
          {message}
        </p>
      )}
      {plans.length === 0 ? (
        <p className="mt-2">No train has XTRA coaches.</p>
      ) : (
        <ul>
          {plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              className={nameOf(plan.class)}
              onRemoved={(result) => {
                setMessage(getRemovalText(result));
                setChanged(result.plans);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
