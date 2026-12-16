import { useState } from 'react';

import { authorizedRequest } from '../../api/session';
import { sellUpgrade } from '../../api/tte.api';
import ConfirmButton from '../../components/ConfirmButton';
import LoadState from '../../components/LoadState';
import SelectField from '../../components/SelectField';
import { useApi } from '../../hooks/useApi';

/** The free seats for this passenger, and the sale for cash. */
function SeatChoice({ tripId, ticket, price, toName, onSold }) {
  const { bookingId, passenger } = ticket;
  const { data, error, reload } = useApi(
    `/tte/trips/${tripId}/standing/${bookingId}/seats`,
    authorizedRequest,
  );
  const [chosen, setChosen] = useState(null);
  if (!data) {
    return <LoadState error={error} onRetry={reload} />;
  }
  if (data.seats.length === 0) {
    return (
      <p role="status" className="mt-2">
        No seat is free up to {toName} right now.
      </p>
    );
  }
  // The first one is in the coach of the passenger. Somebody else may have taken the
  // chosen one, then the list is new.
  const seat =
    data.seats.find(({ label }) => label === chosen) ?? data.seats[0];

  return (
    <>
      <SelectField
        label="Free seat"
        value={seat.label}
        onChange={(event) => setChosen(event.target.value)}
      >
        {data.seats.map(({ label }) => (
          <option key={label}>{label}</option>
        ))}
      </SelectField>
      <ConfirmButton
        // Another seat needs a new question.
        key={seat.label}
        button={`Give seat ${seat.label} for ${price}`}
        question={`Have you taken ${price} in cash from ${passenger.name}?`}
        yes={`Yes, I have ${price}`}
        onConfirm={async () => {
          const { coachId, seatNumber } = seat;
          const { upgrade } = await sellUpgrade(tripId, {
            bookingId,
            coachId,
            seatNumber,
          });
          onSold(passenger, upgrade);
        }}
      />
      <button
        type="button"
        onClick={reload}
        className="mt-2 min-h-11 cursor-pointer text-emerald-800 underline"
      >
        Look again for free seats
      </button>
    </>
  );
}

/**
 * What the TTE can do for a standing passenger: give a seat for cash (R1.12).
 *
 * @param {object} props
 * @param {number} props.tripId
 * @param {object} props.ticket - from the server
 * @param {string} props.price
 * @param {string} props.toName - the last station of the passenger
 * @param {(passenger: object, upgrade: { seat: string }) => void} props.onSold
 */
export default function GiveSeat(props) {
  const { ticket, toName } = props;
  const [isOpen, setIsOpen] = useState(false);

  if (ticket.isPaying) {
    return (
      <p className="mt-2 font-medium text-amber-900">
        Is paying for a seat online right now. Please do not take money.
      </p>
    );
  }
  if (!ticket.canGetSeat) {
    return (
      <p className="mt-2 text-sm">
        Gets off at the next stop ({toName}), so no change is possible.
      </p>
    );
  }
  if (isOpen) {
    return <SeatChoice {...props} />;
  }
  return (
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      className="mt-3 min-h-11 w-full cursor-pointer rounded-md border-2 border-emerald-800 bg-white px-4 py-2 font-medium text-emerald-900 hover:bg-emerald-50"
    >
      Find a free seat
    </button>
  );
}
