import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import { useApi } from '../../hooks/useApi';
import { formatMoment } from '../../lib/dates';
import { formatFare } from '../booking/bookingText';
import { CARD } from './look';

/** The cash that this TTE has taken today for seats (R1.12). */
export default function CashPage() {
  const { data, error, reload } = useApi('/tte/cash', authorizedRequest);

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>Today&apos;s cash</PageHeading>
      <p className="mt-2">
        Only what you have taken today for changes to a seat.
      </p>
      {data ? (
        <>
          <p
            className={`${CARD} flex justify-between gap-4 text-lg font-bold tabular-nums`}
          >
            <span>Cash of today</span>
            <span>{formatFare(data.cashPaisa)}</span>
          </p>
          {data.upgrades.length === 0 ? (
            <p className="mt-4">You have not taken cash today.</p>
          ) : (
            <ul>
              {data.upgrades.map(({ id, train, seat, pricePaisa, paidAt }) => (
                <li key={id} className={`${CARD} flex justify-between gap-4`}>
                  <span>
                    <span className="block font-medium">Seat {seat}</span>
                    <span className="block text-sm text-slate-700">
                      {train.nameEn} ({train.number}), {formatMoment(paidAt)}
                    </span>
                  </span>
                  <span className="font-bold tabular-nums">
                    {formatFare(pricePaisa)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <LoadState error={error} onRetry={reload} />
      )}
    </div>
  );
}
