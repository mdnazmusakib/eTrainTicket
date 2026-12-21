import { useState } from 'react';

import { cancelTicket, findTicket, payRefund } from '../../api/counter.api';
import AmountList from '../../components/AmountList';
import Card from '../../components/Card';
import FormCard from '../../components/FormCard';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useSubmit } from '../../hooks/useSubmit';
import { formatDay, formatMoment, toDhakaDay } from '../../lib/dates';
import { cleanPnr } from '../../lib/pnr';
import { NID_INPUT } from '../auth/nidInput';
import { formatFare } from '../booking/bookingText';
import { useNames } from '../search/useNames';

/** Why a ticket gives no money back now. */
const NO_REFUND = {
  TRIP_CANCELLED:
    'The railway has just cancelled this train. Find the ticket again in a minute. Then you can pay back 100%.',
  NO_REFUNDS: 'Tickets for XTRA coaches and holiday trains are not refundable.',
  TOO_LATE:
    'It is too late. A ticket can be cancelled until 6 hours before the train leaves its first station.',
};

/** The customer changes their mind: the ticket ends, and a part goes back. */
function CancelForm({ ticket, proof, onChange }) {
  const { totalPaisa, cancellation } = ticket;
  const { percent, deductionPaisa, refundPaisa } = cancellation;
  const form = useSubmit(async () =>
    onChange((await cancelTicket(proof, refundPaisa)).booking),
  );

  return (
    <>
      <AmountList
        rows={[
          ['The customer has paid', formatFare(totalPaisa)],
          [`Deduction (${percent}%)`, `−${formatFare(deductionPaisa)}`],
        ]}
        total={['Cash to give back', formatFare(refundPaisa)]}
      />
      <p className="mt-2 text-sm text-slate-700">
        This amount is right until {formatMoment(cancellation.validUntil)}. All
        seats are cancelled together.
      </p>
      <SubmitForm
        form={form}
        look="danger"
        button={`Cancel the ticket and pay ${formatFare(refundPaisa)}`}
      />
    </>
  );
}

/** The railway has cancelled the train: 100% is waiting (R22.11). */
function PayForm({ ticket, proof, onChange }) {
  const form = useSubmit(async () =>
    onChange((await payRefund(proof)).booking),
  );
  const amount = formatFare(ticket.refund.amountPaisa);

  return (
    <>
      <p className="mt-3">
        The railway has cancelled this train ({ticket.trip.cancelReason}). The
        customer gets 100% back.
      </p>
      <AmountList rows={[]} total={['Cash to give back', amount]} />
      <SubmitForm form={form} button={`Pay ${amount}`} />
    </>
  );
}

function NextStep(props) {
  const { refund, cancellation } = props.ticket;

  if (refund?.status === 'PAID') {
    return (
      <p role="status" className="mt-3 font-medium text-brand">
        This ticket is cancelled. {formatFare(refund.amountPaisa)} was paid back
        in cash on {formatMoment(refund.paidAt)}.
      </p>
    );
  }
  if (refund) {
    return <PayForm {...props} />;
  }
  if (cancellation.phase !== 'OPEN') {
    return (
      <p role="status" className="mt-3 font-medium text-amber-900">
        {NO_REFUND[cancellation.phase]}
      </p>
    );
  }
  return <CancelForm {...props} />;
}

/** Pays a counter ticket back, with the PNR and the NID of the customer (R22.8). */
export default function RefundPage() {
  // WHY not in the address, like on other pages: the browser would keep the NID.
  const [found, setFound] = useState(null);
  const { names, error } = useNames();
  const form = useSubmit(async ({ pnr, nid }) => {
    setFound(null);
    const proof = { pnr: cleanPnr(pnr), nid };
    setFound({ proof, ticket: (await findTicket(proof)).booking });
  });

  if (!names) {
    return <LoadState error={error} />;
  }
  const ticket = found?.ticket;
  const journey = ticket && names(ticket);

  return (
    <div className="mx-auto max-w-md">
      <PageHeading>Refunds</PageHeading>
      <p className="mt-2">
        Only for tickets from a counter. Type the PNR of the printed ticket, and
        the NID from the card of the customer.
      </p>
      <FormCard className="mt-4">
        <SubmitForm form={form} button="Find ticket">
          <TextField
            label="PNR"
            name="pnr"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            hint="10 letters and numbers, for example K7M2XW9QTB"
            error={form.fieldErrors.pnr}
          />
          <TextField
            {...NID_INPUT}
            autoComplete="off"
            error={form.fieldErrors.nid}
          />
        </SubmitForm>
      </FormCard>
      {ticket && (
        <Card as="section" aria-labelledby="found-ticket" className="mt-4">
          <h2 id="found-ticket" className="text-lg font-bold">
            {ticket.trip.train.nameEn} ({ticket.trip.train.number})
          </h2>
          <p className="mt-1">
            {journey.from} to {journey.to},{' '}
            {formatDay(toDhakaDay(new Date(ticket.departureAt)))}
          </p>
          <p className="mt-1">
            {journey.className}:{' '}
            {ticket.seats.map(({ label }) => label).join(', ')}
          </p>
          <p className="mt-1 break-words">
            {ticket.passenger.name}, NID {ticket.passenger.nid}
          </p>
          <NextStep
            ticket={ticket}
            proof={found.proof}
            onChange={(changed) => setFound({ ...found, ticket: changed })}
          />
        </Card>
      )}
    </div>
  );
}
