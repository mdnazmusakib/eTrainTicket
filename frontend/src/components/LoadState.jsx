import { toMessage } from '../api/errorMessage';
import Button from './Button';

/**
 * What people see instead of the data: "Loading..." or the error.
 *
 * @param {object} props
 * @param {Error} [props.error]
 * @param {() => void} [props.onRetry] - Shows the button "Try again".
 */
export default function LoadState({ error, onRetry }) {
  if (error) {
    return (
      <div className="mt-4">
        <p role="alert" className="font-medium text-danger">
          {toMessage(error)}
        </p>
        {onRetry && (
          <Button look="quiet" onClick={onRetry} className="mt-2">
            Try again
          </Button>
        )}
      </div>
    );
  }
  return <p className="mt-4">Loading...</p>;
}
