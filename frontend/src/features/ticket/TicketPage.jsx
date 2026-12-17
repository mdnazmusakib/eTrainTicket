import { Link, useParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { useNames } from '../search/useNames';
import TicketCard from './TicketCard';

/** The ticket of a paid booking, to show on the phone or to print (R19). */
export default function TicketPage() {
  const { id } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(id);
  const { data, error, reload } = useApi(
    isNumber ? `/bookings/${id}` : null,
    authorizedRequest,
  );
  const { names, error: namesError } = useNames();

  if (!isNumber) {
    return <BrokenLink />;
  }
  if (!data && [400, 404].includes(error?.status)) {
    return (
      <BrokenLink
        title="This link does not work"
        text="There is no such booking."
      />
    );
  }
  if (!data || !names) {
    return <LoadState error={error ?? namesError} onRetry={error && reload} />;
  }

  const { booking } = data;
  if (booking.status !== 'CONFIRMED') {
    return (
      <BrokenLink
        title="This booking has no ticket"
        text="A ticket is only for a paid booking."
      />
    );
  }
  return (
    <TicketCard booking={booking} names={names}>
      <Link
        to="/bookings"
        className="inline-flex min-h-11 items-center text-emerald-800 underline"
      >
        My bookings
      </Link>
    </TicketCard>
  );
}
