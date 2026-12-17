import { Link } from 'react-router';

import { useAuth } from '../../context/AuthContext';
import { formatFare } from './bookingText';

// BEGINNER VERSION: the same box two times. The phone shows the first one at the
// bottom, and the computer shows the second one beside the seats.
export default function ContinueBar({
  label,
  totalPaisa,
  isDisabled,
  isSending,
  onContinue,
}) {
  const { user } = useAuth();

  return (
    <>
      <div className="sticky bottom-0 -mx-4 mt-6 flex items-center justify-between gap-4 border-t border-slate-300 bg-white px-4 py-3 lg:hidden">
        <p aria-live="polite">
          <span className="block text-sm text-slate-600">{label}</span>
          <span className="block text-lg font-bold">
            {formatFare(totalPaisa)}
          </span>
        </p>
        {user.isVerified ? (
          <button
            type="button"
            disabled={isDisabled || isSending}
            onClick={onContinue}
            className="rounded-md bg-emerald-800 px-6 py-2 font-medium text-white disabled:bg-slate-300"
          >
            {isSending ? 'Please wait...' : 'Continue'}
          </button>
        ) : (
          <Link to="/verify-email" className="text-emerald-800 underline">
            Verify your email to book
          </Link>
        )}
      </div>

      <div className="fixed top-24 right-8 hidden w-72 rounded-lg border border-slate-300 bg-white p-6 lg:block">
        <p aria-live="polite">
          <span className="block text-sm text-slate-600">{label}</span>
          <span className="block text-lg font-bold">
            {formatFare(totalPaisa)}
          </span>
        </p>
        {user.isVerified ? (
          <button
            type="button"
            disabled={isDisabled || isSending}
            onClick={onContinue}
            className="mt-4 w-full rounded-md bg-emerald-800 px-6 py-2 font-medium text-white disabled:bg-slate-300"
          >
            {isSending ? 'Please wait...' : 'Continue'}
          </button>
        ) : (
          <Link to="/verify-email" className="text-emerald-800 underline">
            Verify your email to book
          </Link>
        )}
      </div>
    </>
  );
}
