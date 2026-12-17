import { Link } from 'react-router';

import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { NID_INPUT } from '../auth/nidInput';
import { PHONE_INPUT } from '../auth/phoneInput';
import { countTickets, formatFare } from '../booking/bookingText';

/**
 * The last step of a sale: who is the customer, and has the cash arrived? (R1.9)
 *
 * @param {object} props
 * @param {ReturnType<typeof import('../../hooks/useSubmit').useSubmit>} props.form
 * @param {number} props.count - how many tickets
 * @param {boolean} [props.isStanding] - a ticket without a seat
 * @param {number} props.farePaisa - for one ticket
 */
export default function CustomerForm({
  form,
  count,
  isStanding = false,
  farePaisa,
}) {
  const errors = form.fieldErrors;
  const total = formatFare(count * farePaisa);

  return (
    <section className="mt-6 max-w-md rounded-lg border border-slate-300 bg-white p-4">
      <h2 className="text-lg font-bold">Customer and cash</h2>
      <p className="mt-1 text-sm text-slate-700">
        {isStanding
          ? 'Please type the NID of the person who travels.'
          : 'The NID counts for all seats, also for children.'}{' '}
        One NID can have 4 tickets per day, online and at the counter together.
      </p>
      <SubmitForm
        form={form}
        isDisabled={count === 0}
        button={
          count === 0
            ? 'Choose seats first'
            : `${total} received: sell ${countTickets(count, isStanding)}`
        }
      >
        {/* autoComplete off: the next customer must not see these numbers. */}
        <TextField
          label="Full name"
          name="name"
          maxLength={100}
          autoComplete="off"
          error={errors.name}
        />
        <TextField {...PHONE_INPUT} autoComplete="off" error={errors.phone} />
        <TextField
          {...NID_INPUT}
          hint="10, 13 or 17 digits. This is a learning project, so please type no real number."
          autoComplete="off"
          error={errors.nid}
        />
        <p className="mt-4 flex justify-between gap-4 border-t border-slate-200 pt-3 text-lg font-bold">
          <span>Cash to take</span>
          <span className="tabular-nums">{total}</span>
        </p>
      </SubmitForm>
      {form.message && (
        <p className="mt-3 text-sm">
          Not sure if the ticket was sold? Look at{' '}
          <Link
            to="/counter/sales"
            className="font-medium text-emerald-800 underline"
          >
            your sales of today
          </Link>{' '}
          first.
        </p>
      )}
    </section>
  );
}
