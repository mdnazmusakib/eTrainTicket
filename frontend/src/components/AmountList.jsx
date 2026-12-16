/**
 * Amounts of money below each other, with the sum at the end.
 *
 * @param {object} props
 * @param {[name: string, amount: string][]} props.rows - for example ["Service charge", "৳20"]
 * @param {[name: string, amount: string]} props.total
 */
export default function AmountList({ rows, total }) {
  return (
    <dl className="mt-2">
      {rows.map(([name, amount]) => (
        <div key={name} className="flex justify-between gap-4 py-1">
          <dt className="text-slate-600">{name}</dt>
          <dd className="tabular-nums">{amount}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-slate-200 pt-2 text-lg font-bold">
        <dt>{total[0]}</dt>
        <dd className="tabular-nums">{total[1]}</dd>
      </div>
    </dl>
  );
}
