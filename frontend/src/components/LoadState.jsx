import { toMessage } from '../api/errorMessage';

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
        <p role="alert" className="font-medium text-red-700">
          {toMessage(error)}
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 min-h-11 cursor-pointer rounded-md border border-slate-400 bg-white px-4 py-2 font-medium"
          >
            Try again
          </button>
        )}
      </div>
    );
  }
  return <p className="mt-4">Loading...</p>;
}
