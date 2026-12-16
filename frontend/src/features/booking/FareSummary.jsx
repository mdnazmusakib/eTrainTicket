import AmountList from '../../components/AmountList';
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
    [
      `Fare for ${countSeats(seats.length)}`,
      formatFare(totalPaisa - servicePaisa),
    ],
    ['Service charge', formatFare(servicePaisa)],
  ];

  return (
    <section className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
      <h2 className="font-bold">Price</h2>
      <AmountList rows={rows} total={['Total', formatFare(totalPaisa)]} />
      {note && <p className="mt-3 font-medium text-amber-900">{note}</p>}
    </section>
  );
}
