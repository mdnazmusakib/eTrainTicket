import AmountList from '../../components/AmountList';
import Card from '../../components/Card';
import { countTickets, formatFare } from './bookingText';

/**
 * The price and its parts. The server has calculated it once, for the hold.
 *
 * @param {object} props
 * @param {{ farePaisa: number, serviceChargePaisa: number }[]} props.seats
 * @param {number} props.totalPaisa
 * @param {boolean} [props.isStanding]
 * @param {number} [props.upgradePaisa] - for the change from standing to a seat
 * @param {string} [props.note] - what the user must know before the payment
 */
export default function FareSummary({
  seats,
  totalPaisa,
  isStanding = false,
  upgradePaisa = 0,
  note,
}) {
  const servicePaisa = seats.reduce(
    (sum, { serviceChargePaisa }) => sum + serviceChargePaisa,
    0,
  );
  const rows = [
    [
      `Fare for ${countTickets(seats.length, isStanding)}`,
      formatFare(totalPaisa - servicePaisa - upgradePaisa),
    ],
    ['Service charge', formatFare(servicePaisa)],
    // Paid on the train (BR-22).
    ...(upgradePaisa > 0
      ? [['Change to a seat', formatFare(upgradePaisa)]]
      : []),
  ];

  return (
    <Card as="section" className="mt-4">
      <h2 className="font-bold">Price</h2>
      <AmountList rows={rows} total={['Total', formatFare(totalPaisa)]} />
      {note && <p className="mt-3 font-medium text-amber-900">{note}</p>}
    </Card>
  );
}
