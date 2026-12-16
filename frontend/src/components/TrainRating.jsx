import StarIcon from './StarIcon';

/**
 * What passengers think about a train, before somebody buys (R11.5).
 *
 * @param {{ rating: { average: number, count: number } | null }} props
 */
export default function TrainRating({ rating }) {
  if (!rating) {
    return <p className="mt-1 text-sm text-slate-600">No ratings yet</p>;
  }
  const { average, count } = rating;

  return (
    <p className="mt-1 flex items-center gap-1 text-sm text-slate-700">
      <StarIcon />
      <span>
        <span className="font-medium">{average.toFixed(1)} out of 5</span> ·{' '}
        {count.toLocaleString('en')} rating{count === 1 ? '' : 's'}
      </span>
    </p>
  );
}
