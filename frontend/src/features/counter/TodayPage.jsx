import { Link } from 'react-router';

import { authorizedRequest } from '../../api/session';
import AmountList from '../../components/AmountList';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import { useApi } from '../../hooks/useApi';
import { formatMoment } from '../../lib/dates';
import { formatFare } from '../booking/bookingText';
import { useNames } from '../search/useNames';

const CARD = 'mt-3 rounded-lg border border-slate-300 bg-white p-4';

function SaleCard({ sale, names }) {
  const { id, status, pnr, trip, seats, passenger, totalPaisa, soldAt } = sale;
  const { from, to, className } = names(sale);

  return (
    <li className={CARD}>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-mono font-bold tracking-wider">{pnr}</h3>
        <p className="font-bold tabular-nums">{formatFare(totalPaisa)}</p>
      </div>
      <p className="mt-1">
        {trip.train.nameEn} ({trip.train.number}), {from} to {to}
      </p>
      <p className="mt-1 text-sm break-words text-slate-700">
        {className}: {seats.map(({ label }) => label).join(', ')}.{' '}
        {passenger.name}, {formatMoment(soldAt)}
      </p>
      {status === 'CONFIRMED' ? (
        <Link
          to={`/counter/sales/${id}`}
          className="inline-flex min-h-11 items-center font-medium text-emerald-800 underline"
        >
          Print {pnr}
        </Link>
      ) : (
        <p className="mt-2 font-medium text-red-800">Cancelled</p>
      )}
    </li>
  );
}

/** What this staff member has sold and paid back today, and the cash of it. */
export default function TodayPage() {
  const { data, error, reload } = useApi('/counter/sales', authorizedRequest);
  const { names, error: namesError } = useNames();

  if (!data || !names) {
    return <LoadState error={error ?? namesError} onRetry={error && reload} />;
  }
  const { sales, refunds, soldPaisa, refundedPaisa, cashPaisa } = data;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>Today&apos;s sales</PageHeading>
      <p className="mt-2">Only what you have sold and paid back today.</p>
      <section className={CARD}>
        <h2 className="font-bold">Your cash</h2>
        <AmountList
          rows={[
            ['Sold', formatFare(soldPaisa)],
            ['Paid back', `−${formatFare(refundedPaisa)}`],
          ]}
          // Below 0 when the refunds of older tickets are more than the sales.
          total={[
            'Cash of today',
            `${cashPaisa < 0 ? '−' : ''}${formatFare(Math.abs(cashPaisa))}`,
          ]}
        />
      </section>
      <h2 className="mt-8 text-lg font-bold">Sold</h2>
      {sales.length === 0 ? (
        <p className="mt-2">You have not sold a ticket today.</p>
      ) : (
        <ul>
          {sales.map((sale) => (
            <SaleCard key={sale.id} sale={sale} names={names} />
          ))}
        </ul>
      )}
      <h2 className="mt-8 text-lg font-bold">Paid back</h2>
      {refunds.length === 0 ? (
        <p className="mt-2">You have not paid a refund today.</p>
      ) : (
        <ul>
          {refunds.map(({ id, pnr, amountPaisa, paidAt }) => (
            <li key={id} className={`${CARD} flex justify-between gap-4`}>
              <span>
                <span className="font-mono font-bold tracking-wider">
                  {pnr}
                </span>
                <span className="block text-sm text-slate-700">
                  {formatMoment(paidAt)}
                </span>
              </span>
              <span className="font-bold tabular-nums">
                {formatFare(amountPaisa)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
