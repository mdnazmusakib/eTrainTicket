/**
 * The person on a ticket. The last digits are enough to compare with the ID card
 * (BR-26).
 *
 * @param {{ passenger: { name: string, nid: string, phone: string } }} props
 */
export default function Passenger({ passenger: { name, nid, phone } }) {
  return (
    <>
      <p className="font-medium wrap-anywhere">{name}</p>
      <p className="text-sm wrap-anywhere text-slate-700 tabular-nums">
        NID {nid}, phone {phone}
      </p>
    </>
  );
}
