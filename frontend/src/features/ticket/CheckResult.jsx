import { useNames } from '../search/useNames';
import JourneyDetails from '../booking/JourneyDetails';
import LoadState from '../../components/LoadState';

/** What the server says -> what people see. Never only a color (R16). */
const RESULTS = {
  VALID: {
    title: 'This ticket is real',
    text: 'Compare the name and the NID with the ID card of the passenger, and look at the date.',
    style: 'border-emerald-800 bg-emerald-50',
    icon: 'm7.5 12.5 3 3 6-7',
  },
  JOURNEY_OVER: {
    title: 'This ticket is real, but the journey is over',
    text: 'It cannot be used again.',
    style: 'border-amber-600 bg-amber-50',
    icon: 'M12 7v5l3 2',
  },
  CANCELLED: {
    title: 'This ticket was cancelled',
    text: 'It is not valid any more.',
    style: 'border-red-700 bg-red-50',
    icon: 'm8.5 8.5 7 7m0-7-7 7',
  },
  REFUNDED: {
    title: 'This ticket was cancelled and refunded',
    text: 'The money went back to the buyer. The ticket is not valid any more.',
    style: 'border-red-700 bg-red-50',
    icon: 'm8.5 8.5 7 7m0-7-7 7',
  },
  FAKE: {
    title: 'This ticket is fake',
    text: 'We have no ticket with this PNR. Please check that every letter and number is right.',
    style: 'border-red-700 bg-red-50',
    icon: 'm8.5 8.5 7 7m0-7-7 7',
  },
};

function Details({ ticket }) {
  const { names, error } = useNames();
  if (!names) {
    return <LoadState error={error} />;
  }
  const { passenger } = ticket;

  return (
    <section className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
      <h3 className="text-lg font-bold">
        {ticket.train.nameEn} ({ticket.train.number})
      </h3>
      <JourneyDetails
        {...ticket}
        {...names(ticket)}
        isStanding={ticket.seats.some(({ type }) => type === 'STANDING')}
      />
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-sm">
        <div className="col-span-2">
          <dt className="text-slate-600">Passenger</dt>
          <dd className="font-medium break-words">{passenger.name}</dd>
        </div>
        <div>
          <dt className="text-slate-600">NID</dt>
          <dd className="font-medium tabular-nums">{passenger.nid}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Mobile number</dt>
          <dd className="font-medium tabular-nums">{passenger.phone}</dd>
        </div>
      </dl>
    </section>
  );
}

/**
 * The answer to "is this ticket real?".
 *
 * @param {object} props
 * @param {string} props.pnr
 * @param {keyof typeof RESULTS} props.result
 * @param {object | null} props.ticket
 */
export default function CheckResult({ pnr, result, ticket }) {
  const { title, text, style, icon } = RESULTS[result];

  return (
    <>
      <section
        role="status"
        className={`mt-6 flex gap-4 rounded-lg border-2 p-4 ${style}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-10 shrink-0 fill-none stroke-slate-900 stroke-2"
        >
          <circle cx="12" cy="12" r="10" />
          <path d={icon} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="min-w-0">
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="mt-1">{text}</p>
          <p className="mt-1 text-sm">
            PNR: <span className="font-mono font-bold">{pnr}</span>
          </p>
        </div>
      </section>
      {ticket && <Details ticket={ticket} />}
    </>
  );
}
