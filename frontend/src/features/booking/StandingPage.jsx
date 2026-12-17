import { useState } from 'react';
import { useNavigate } from 'react-router';

import { sellStandingTicket } from '../../api/counter.api';
import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import Notice from '../../components/Notice';
import SideLayout from '../../components/SideLayout';
import TextLink from '../../components/TextLink';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { toDhakaDay } from '../../lib/dates';
import CustomerForm from '../counter/CustomerForm';
import { toSearchUrl } from '../search/searchUrls';
import { useSalesArea } from '../search/useSalesArea';
import { NOT_REFUNDABLE, formatFare, getStandingNote } from './bookingText';
import ContinueBar from './ContinueBar';
import JourneyCard from './JourneyCard';
import { HoldError, Note, WaitNote } from './SaleNotes';
import { useLiveSeats } from './useLiveSeats';
import { useTripLink } from './useTripLink';

/** The only class with standing tickets (R12.1). */
const CLASS_CODE = 'SHOVAN';

function StandingOffer({ tripId, from, to, className }) {
  const navigate = useNavigate();
  const area = useSalesArea();
  const isCounter = area !== '';
  const journey = { from: from.code, to: to.code, class: CLASS_CODE };
  const { data, error, reload } = useApi(
    `${area}/trips/${tripId}/seat-map?${new URLSearchParams(journey)}`,
    authorizedRequest,
  );
  // The places change together with the seats.
  useLiveSeats(tripId, reload);
  const [holdError, setHoldError] = useState(null);
  const [isSending, setIsSending] = useState(false);

  const saleForm = useSubmit(async (customer) => {
    try {
      const { booking } = await sellStandingTicket({
        tripId,
        ...journey,
        ...customer,
      });
      // replace: the back button must not open an old sale again.
      navigate(`/counter/sales/${booking.id}`, { replace: true });
    } catch (caught) {
      reload();
      throw caught;
    }
  });

  async function hold() {
    setHoldError(null);
    setIsSending(true);
    try {
      const { booking } = await authorizedRequest('/bookings/standing', {
        method: 'POST',
        body: { tripId, ...journey },
      });
      navigate(`/bookings/${booking.id}`);
    } catch (caught) {
      setHoldError(caught);
      setIsSending(false);
      reload();
    }
  }

  if (!data && ![400, 404].includes(error?.status)) {
    return <LoadState error={error} onRetry={reload} />;
  }
  const trip = data?.seatMap;
  if (!trip?.standing) {
    return (
      <BrokenLink
        title="This link does not work"
        text="This train does not run on this way or on this day, or it has no standing tickets."
      />
    );
  }

  const { phase, freePlaces, farePaisa } = trip.standing;
  const saleNote = getStandingNote(phase, freePlaces, isCounter);
  const isWaiting = trip.waitMs > 0;
  const day = toDhakaDay(new Date(trip.departureAt));
  const nextStep = (
    <>
      {holdError && !isWaiting && <HoldError error={holdError} />}
      {!saleNote && isCounter && (
        <CustomerForm
          form={saleForm}
          count={1}
          isStanding
          farePaisa={farePaisa}
        />
      )}
      {!saleNote && !isCounter && (
        <ContinueBar
          label="1 standing ticket"
          totalPaisa={farePaisa}
          isDisabled={isWaiting || trip.ticketsLeftToday === 0}
          isSending={isSending}
          onContinue={hold}
        />
      )}
    </>
  );

  return (
    <>
      <TextLink to={toSearchUrl({ ...journey, date: day }, area)}>
        Back to the trains
      </TextLink>
      <JourneyCard
        step="Standing ticket"
        {...trip}
        from={from.nameEn}
        to={to.nameEn}
        className={className}
        seats={[]}
        isStanding
      />
      <SideLayout side={nextStep}>
        <Notice tone="warning">
          <h2 className="text-lg font-bold">
            {isCounter
              ? 'Please tell the customer: there is no seat'
              : 'You have no seat with this ticket'}
          </h2>
          <p className="mt-1">
            A standing ticket costs less, but the passenger stands for the whole
            journey. We choose the {className} coach with the most space. Each
            person can have only one standing ticket for this train.
          </p>
        </Notice>
        {error && <LoadState error={error} />}
        {saleNote ? (
          <div role="status">
            <Note>{saleNote}</Note>
          </div>
        ) : (
          <p className="mt-4 text-lg">
            <strong className="tabular-nums">{formatFare(farePaisa)}</strong>,{' '}
            {freePlaces} standing {freePlaces === 1 ? 'place' : 'places'} free
          </p>
        )}
        {!trip.isRefundable && (
          <Note>
            <strong>
              {isCounter
                ? 'Please tell the customer: this ticket is not refundable.'
                : NOT_REFUNDABLE}
            </strong>
          </Note>
        )}
        {isWaiting && <WaitNote waitMs={trip.waitMs} onEnd={reload} />}
        {trip.ticketsLeftToday === 0 && (
          <Note>You have 4 tickets today. This is the limit for one day.</Note>
        )}
      </SideLayout>
    </>
  );
}

/** Buying a ticket without a seat, online or at the counter (R8.4, R12). */
export default function StandingPage() {
  const { info, error, journey } = useTripLink();

  if (!info) {
    return <LoadState error={error} />;
  }
  if (!journey) {
    return <BrokenLink />;
  }
  const { displayName } = info.coachClasses.find(
    ({ code }) => code === CLASS_CODE,
  );
  return (
    <StandingOffer
      // Another journey starts again, without an old message.
      key={`${journey.tripId}-${journey.from.code}-${journey.to.code}`}
      {...journey}
      className={displayName}
    />
  );
}
