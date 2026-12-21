import Button from '../../components/Button';
import StickyBar from '../../components/StickyBar';
import TextLink from '../../components/TextLink';
import { useAuth } from '../../context/AuthContext';
import { formatFare } from './bookingText';

/**
 * The price and the next step, at the bottom of a phone or beside the seats.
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
    <StickyBar>
      <p aria-live="polite">
        <span className="block text-sm text-slate-600">{label}</span>
        <span className="block text-2xl font-bold tabular-nums">
          {formatFare(totalPaisa)}
        </span>
      </p>
      {user.isVerified ? (
        <Button disabled={isDisabled || isSending} onClick={onContinue}>
          {isSending ? 'Please wait...' : 'Continue'}
        </Button>
      ) : (
        <TextLink to="/verify-email">Verify your email to book</TextLink>
      )}
    </StickyBar>
  );
}
