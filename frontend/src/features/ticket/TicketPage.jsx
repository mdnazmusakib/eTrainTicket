import { QRCodeSVG } from 'qrcode.react';
import { Link, useParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { toVerifyUrl } from '../../lib/pnr';
import { formatFare } from '../booking/bookingText';
import JourneyCard from '../booking/JourneyCard';
import { useNames } from '../search/useNames';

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
      <div className="mt-6 flex flex-wrap items-center gap-4 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-11 cursor-pointer rounded-md bg-emerald-800 px-6 py-2 font-medium text-white hover:bg-emerald-900"
        >
          Print or save as PDF
        </button>
        <Link
          to="/bookings"
          className="inline-flex min-h-11 items-center text-emerald-800 underline"
        >
          My bookings
        </Link>
      </div>
    </>
  );
}
