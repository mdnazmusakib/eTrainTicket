import { QRCodeSVG } from 'qrcode.react';

import { toVerifyUrl } from '../../lib/pnr';
import { formatFare } from '../booking/bookingText';
import JourneyCard from '../booking/JourneyCard';

/**
 * A paid ticket with its QR code, and the button to print it (R19). The same for
 * tickets from the website and from the counter.
 *
 * @param {object} props
 * @param {object} props.booking
 * @param {NonNullable<ReturnType<typeof import('../search/useNames').useNames>['names']>} props.names
 * @param {string} [props.note] - one more text for the paper
 * @param {import('react').ReactNode} props.children - the links next to the button
 */
export default function TicketCard({ booking, names, note, children }) {
  const { passenger, pnr } = booking;

  return (
    <>
      <JourneyCard
        step="Ticket"
        {...booking}
        train={booking.trip.train}
        {...names(booking)}
      />
      <section className="mt-4 flex flex-col items-center gap-6 rounded-lg border border-slate-300 bg-white p-4 sm:flex-row">
        {/* The full address, so every phone camera can open it. White around the
            code (marginSize) is part of the code: without it, cameras fail. */}
        <QRCodeSVG
          value={`${window.location.origin}${toVerifyUrl(pnr)}`}
          size={176}
          marginSize={4}
          title="QR code to verify this ticket"
          className="shrink-0"
        />
        <dl className="grid w-full grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div className="col-span-2">
            <dt className="text-slate-600">PNR</dt>
            <dd className="font-mono text-2xl font-bold tracking-wider">
              {pnr}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-600">Passenger</dt>
            <dd className="font-medium break-words">{passenger.name}</dd>
          </div>
          <div>
            <dt className="text-slate-600">NID</dt>
            <dd className="font-medium tabular-nums">{passenger.nid}</dd>
          </div>
          <div>
            <dt className="text-slate-600">Paid</dt>
            <dd className="font-medium">{formatFare(booking.totalPaisa)}</dd>
          </div>
        </dl>
      </section>
      <p className="mt-4 text-sm text-slate-700">
        Show this page or the paper on the train, together with your ID card.
        Everybody with the PNR can see your name and your journey, so do not
        share a photo of it.
      </p>
      {note && <p className="mt-2 text-sm text-slate-700">{note}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-4 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-11 cursor-pointer rounded-md bg-emerald-800 px-6 py-2 font-medium text-white hover:bg-emerald-900"
        >
          Print or save as PDF
        </button>
        {children}
      </div>
    </>
  );
}
