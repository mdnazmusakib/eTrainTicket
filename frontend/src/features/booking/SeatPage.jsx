import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { sellTicket } from '../../api/counter.api';
import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import SideLayout from '../../components/SideLayout';
import TextLink from '../../components/TextLink';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { toDhakaDay } from '../../lib/dates';
import CustomerForm from '../counter/CustomerForm';
import { getLineKey, getLineName } from '../search/classLines';
import { toSearchUrl } from '../search/searchUrls';
import { useSalesArea } from '../search/useSalesArea';
import { NOT_REFUNDABLE, countSeats, getSaleNote } from './bookingText';
import ContinueBar from './ContinueBar';
import JourneyCard from './JourneyCard';
import LostSeatsDialog from './LostSeatsDialog';
import { ClassPicker, CoachPicker } from './Pickers';
import { HoldError, Note, WaitNote } from './SaleNotes';
import SeatGrid, { Legend } from './SeatGrid';
import { checkSeats, isChosen, toggleSeat } from './seatSelection';
import { useLiveSeats } from './useLiveSeats';
import { useTripLink } from './useTripLink';

function SeatChooser({ tripId, from, to, info }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const area = useSalesArea();
  const isCounter = area !== '';
  const classCode = params.get('class') ?? '';
  const isExtra = params.get('xtra') === 'true';
  const line = { code: classCode, isExtra };
  const query = new URLSearchParams({
    from: from.code,
    to: to.code,
    class: classCode,
    ...(isExtra && { xtra: 'true' }),
  });
  const { data, error, lastData, reload } = useApi(
    `${area}/trips/${tripId}/seat-map?${query}`,
    authorizedRequest,
  );
  const { viewers, isLive } = useLiveSeats(tripId, reload);

  const [chosenSeats, setChosenSeats] = useState([]);
  const [coachId, setCoachId] = useState(null);
  const [message, setMessage] = useState(null);
  const [holdError, setHoldError] = useState(null);
  const [isSending, setIsSending] = useState(false);

  /** The chosen seats, as the server wants them. */
  const toChoice = (seats) => ({
    tripId,
    from: from.code,
    to: to.code,
    class: classCode,
    seats: seats.map(({ coachId: id, seatNumber }) => ({
      coachId: id,
      seatNumber,
    })),
  });

  // Only at the counter: the sale is the last step, without a hold (R1.9).
  const saleForm = useSubmit(async (customer) => {
    try {
      const { booking } = await sellTicket({
        ...toChoice(chosenSeats),
        ...customer,
      });
      // replace: the back button must not open an old sale again.
      navigate(`/counter/sales/${booking.id}`, { replace: true });
    } catch (caught) {
      // Shows which seat is gone.
      reload();
      throw caught;
    }
  });

  // While another class is loading, the train and the classes stay on the screen.
  const trip = (data ?? lastData)?.seatMap;
  if (!trip && [400, 404].includes(error?.status)) {
    return (
      <BrokenLink
        title="This link does not work"
        text="This train does not run on this way or on this day, or it does not have this class."
      />
    );
  }
  if (!trip) {
    return <LoadState error={error} onRetry={reload} />;
  }

  const classNames = Object.fromEntries(
    info.coachClasses.map(({ code, displayName }) => [code, displayName]),
  );
  const coaches = data?.seatMap.coaches ?? [];
  const coach =
    coaches.find(({ id }) => id === coachId) ??
    coaches.find(({ freeSeats }) => freeSeats > 0) ??
    coaches[0];
  // The newest map decides: a chosen seat may be gone since the last click.
  const { free, lost } = checkSeats(chosenSeats, coaches);
  const chosenClass = trip.classes.find(
    (one) => getLineKey(one) === getLineKey(line),
  );
  const freeSeats = chosenClass?.freeSeats ?? 0;
  const maxSeats = Math.min(trip.ticketsLeftToday, freeSeats);
  const isWaiting = trip.waitMs > 0;

  function changeClass(next) {
    if (getLineKey(next) === getLineKey(line)) {
      return;
    }
    // One booking has one class, and normal or XTRA coaches (BR-25, BR-40).
    const rule =
      next.code === classCode
        ? 'One booking cannot have normal and XTRA seats'
        : 'One booking has only one class';
    setMessage(
      free.length > 0
        ? `${rule}, so ${free.map(({ label }) => label).join(', ')} is not selected any more.`
        : null,
    );
    setChosenSeats([]);
    setCoachId(null);
    setHoldError(null);
    // WHY replace: the back button should go back to the trains, and not through
    // every class.
    setParams(
      (old) => {
        old.set('class', next.code);
        if (next.isExtra) {
          old.set('xtra', 'true');
        } else {
          old.delete('xtra');
        }
        return old;
      },
      { replace: true },
    );
  }

  function toggle(seat) {
    if (!isChosen(free, seat) && free.length >= maxSeats) {
      setMessage(
        `You can select at most ${countSeats(maxSeats)} now. The limit is 4 tickets per day.`,
      );
      return;
    }
    setMessage(null);
    setHoldError(null);
    setChosenSeats(toggleSeat(free, seat));
  }

  async function hold(seats) {
    setChosenSeats(seats);
    setHoldError(null);
    setIsSending(true);
    try {
      const { booking } = await authorizedRequest('/bookings', {
        method: 'POST',
        body: toChoice(seats),
      });
      navigate(`/bookings/${booking.id}`);
    } catch (caught) {
      setHoldError(caught);
      setIsSending(false);
      // Shows which seat is gone.
      reload();
    }
  }

  const day = toDhakaDay(new Date(trip.departureAt));
  const saleNote = getSaleNote(trip.phase, freeSeats, isCounter);
  const top = (
    <>
      <TextLink
        to={toSearchUrl(
          { from: from.code, to: to.code, date: day, class: classCode },
          area,
        )}
      >
        Back to the trains
      </TextLink>
      <JourneyCard
        step="Select seats"
        {...trip}
        from={from.nameEn}
        to={to.nameEn}
        className={getLineName(classNames[classCode] ?? classCode, isExtra)}
        seats={free}
      />
    </>
  );

  // Also when the railway cancels the train while this page is open (R22.11).
  if (trip.phase === 'CANCELLED') {
    return (
      <>
        {top}
        <div role="alert">
          <Note>{saleNote}</Note>
        </div>
      </>
    );
  }
  const nextStep = coach && (
    <>
      {/* The note beside it already says how long to wait. */}
      {holdError && !isWaiting && <HoldError error={holdError} />}
      {isCounter ? (
        <CustomerForm
          form={saleForm}
          count={free.length}
          farePaisa={chosenClass.farePaisa}
        />
      ) : (
        <ContinueBar
          label={`${countSeats(free.length)} selected`}
          totalPaisa={free.length * chosenClass.farePaisa}
          isDisabled={free.length === 0 || isWaiting}
          isSending={isSending}
          onContinue={() => hold(free)}
        />
      )}
    </>
  );

  return (
    <>
      {top}
      <SideLayout side={nextStep}>
        <Note>
          Other people may be buying seats on this train right now. A green seat
          can become free again, for example when a payment fails.
          {viewers > 1 && ` ${viewers} people are looking at this train now.`}
        </Note>
        {!isLive && (
          <p role="status" className="mt-2 text-sm font-medium text-amber-900">
            No live updates right now. We are trying to connect again.
          </p>
        )}

        <ClassPicker
          classes={trip.classes}
          classNames={classNames}
          value={line}
          onChange={changeClass}
        />
        {message && (
          <p role="status" className="mt-3 font-medium text-amber-900">
            {message}
          </p>
        )}
        {error && <LoadState error={error} />}
        {!data && !error && <LoadState />}
        {coach && (
          <>
            {saleNote && <Note>{saleNote}</Note>}
            {!data.seatMap.isRefundable && (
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
              <Note>
                You have 4 tickets today. This is the limit for one day, so you
                can only look at the seats.
              </Note>
            )}
            <CoachPicker
              coaches={coaches}
              value={coach}
              onChange={setCoachId}
            />
            <section className="mt-6">
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-bold">Select seats</h2>
                <p className="text-sm font-medium text-brand">
                  {free.length} selected
                </p>
              </div>
              <Legend />
              <SeatGrid
                layout={data.seatMap.layout}
                coach={coach}
                seats={free}
                isOnSale={maxSeats > 0}
                onToggle={toggle}
              />
            </section>
          </>
        )}
      </SideLayout>
      {lost.length > 0 && !isSending && !saleForm.isSending && (
        <LostSeatsDialog
          lost={lost}
          free={free}
          // At the counter, the customer must still pay for the others.
          onContinue={() => (isCounter ? setChosenSeats(free) : hold(free))}
          onChooseAgain={() => setChosenSeats(free)}
        />
      )}
    </>
  );
}

/** Choosing seats for one train (R3.1, R26). The journey and the class are in the URL. */
export default function SeatPage() {
  const [params] = useSearchParams();
  const { info, error, journey } = useTripLink();

  if (!info) {
    return <LoadState error={error} />;
  }
  // People can change the URL.
  const hasClass = info.coachClasses.some(
    ({ code }) => code === params.get('class'),
  );
  if (!journey || !hasClass) {
    return <BrokenLink />;
  }
  return (
    <SeatChooser
      // Another journey starts with no chosen seats.
      key={`${journey.tripId}-${journey.from.code}-${journey.to.code}`}
      {...journey}
      info={info}
    />
  );
}
