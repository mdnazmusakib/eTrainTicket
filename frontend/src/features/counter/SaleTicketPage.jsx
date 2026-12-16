import { Link, useParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { useNames } from '../search/useNames';
import TicketCard from '../ticket/TicketCard';

const LINK = 'inline-flex min-h-11 items-center text-emerald-800 underline';

/** A ticket from the counter, to print for the customer (R1.9, R19). */
export default function SaleTicketPage() {
  const { id } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(id);
  const { data, error, reload } = useApi(
    isNumber ? `/counter/sales/${id}` : null,
    authorizedRequest,
  );
  const { names, error: namesError } = useNames();

  if (!isNumber || (!data && error?.status === 404)) {
    return (
      <BrokenLink
        title="This link does not work"
        text="You have not sold such a ticket."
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
        title="This ticket is cancelled"
        text="It cannot be printed any more."
      />
    );
  }
  return (
    <TicketCard
      booking={booking}
      names={names}
      note={
        booking.isRefundable
          ? 'To get money back, bring this paper and your NID card to a ticket counter, at least 6 hours before the train leaves its first station.'
          : 'This ticket is not refundable.'
      }
    >
      <Link to="/counter" className={LINK}>
        Sell the next ticket
      </Link>
    </TicketCard>
  );
}
