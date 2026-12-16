import { countSeats, formatFare } from './bookingText';

/**
 * The price and its parts. The server has calculated it once, for the hold.
 *
 * @param {object} props
 * @param {{ farePaisa: number, serviceChargePaisa: number }[]} props.seats
 * @param {number} props.totalPaisa
 * @param {string} [props.note] - what the user must know before the payment
 */
export default function FareSummary({ seats, totalPaisa, note }) {
  const servicePaisa = seats.reduce(
    (sum, { serviceChargePaisa }) => sum + serviceChargePaisa,
    0,
  );
  const rows = [
    [`Fare for ${countSeats(seats.length)}`, totalPaisa - servicePaisa],
    ['Service charge', servicePaisa],
  ];

  return (
    <section className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
      <h2 className="font-bold">Price</h2>
      <dl className="mt-2">
        {rows.map(([name, paisa]) => (
          <div key={name} className="flex justify-between py-1">
            <dt className="text-slate-600">{name}</dt>
            <dd className="tabular-nums">{formatFare(paisa)}</dd>
          </div>
        ))}
        <div className="mt-1 flex justify-between border-t border-slate-200 pt-2 text-lg font-bold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatFare(totalPaisa)}</dd>
        </div>
      </dl>
      {note && <p className="mt-3 font-medium text-amber-900">{note}</p>}
    </section>
  );
}
