import { useState } from 'react';

import { addExtraCoaches, removeExtraCoaches } from '../../api/organizer.api';
import { authorizedRequest } from '../../api/session';
import FormCard from '../../components/FormCard';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import SelectField from '../../components/SelectField';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { formatDay, formatPeriod, getSaleDays } from '../../lib/dates';
import { useTravelInfo } from '../search/useTravelInfo';
import RemovableCard, { countCoaches } from './RemovableCard';

const COUNTS = [1, 2, 3, 4, 5];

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
  const { first: today } = getSaleDays();

  return (
    <FormCard as="section" className="mt-4">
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
    </FormCard>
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
  const { id, train, coachCount, firstDate, lastDate, codes } = plan;

  return (
    <RemovableCard
      title={`${train.nameEn} (${train.number})`}
      removeLabel={`Remove XTRA coaches of train ${train.number}, ${className}, ${formatDay(firstDate)}`}
      onRemove={async () => onRemoved(await removeExtraCoaches(id))}
      busyDates={plan.busyDates}
      removedText={
        plan.isRemoved &&
        'Removed. Only coaches with passengers are still on the train.'
      }
    >
      <p className="mt-1">
        {className}, {countCoaches(coachCount)}
        {codes.length > 0 && `: ${codes.join(', ')}`}
      </p>
      <p className="mt-1">{formatPeriod(firstDate, lastDate)}</p>
    </RemovableCard>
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
        <p role="status" className="mt-2 font-medium text-brand">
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
