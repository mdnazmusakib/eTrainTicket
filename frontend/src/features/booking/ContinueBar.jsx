import { Link } from 'react-router';

import { useAuth } from '../../context/AuthContext';
import { formatFare } from './bookingText';

/**
 * The price and the next step. On a small screen, it stays at the bottom.
 *
 * @param {object} props
 * @param {string} props.label - what the user buys, for example "2 seats selected"
 * @param {number} props.totalPaisa
 * @param {boolean} props.isDisabled
 * @param {boolean} props.isSending
 * @param {() => void} props.onContinue
 */
export default function ContinueBar({
  label,
  totalPaisa,
  isDisabled,
  isSending,
  onContinue,
}) {
  const { user } = useAuth();

  return (
    <div className="sticky bottom-0 -mx-4 mt-6 flex items-center justify-between gap-4 border-t border-slate-300 bg-white px-4 py-3">
      <p aria-live="polite">
        <span className="block text-sm text-slate-600">{label}</span>
        <span className="block text-lg font-bold tabular-nums">
          {formatFare(totalPaisa)}
        </span>
      </p>
      {user.isVerified ? (
        <button
          type="button"
          disabled={isDisabled || isSending}
          onClick={onContinue}
          className="min-h-11 cursor-pointer rounded-md bg-emerald-800 px-6 py-2 font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700"
        >
          {isSending ? 'Please wait...' : 'Continue'}
        </button>
      ) : (
        <Link to="/verify-email" className="text-emerald-800 underline">
          Verify your email to book
        </Link>
      )}
    </div>
  );
}
