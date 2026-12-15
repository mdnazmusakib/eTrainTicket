import { toMessage } from '../api/errorMessage';

/**
 * What people see instead of the data: "Loading..." or the error.
 *
 * @param {object} props
 * @param {Error} [props.error]
 */
export default function LoadState({ error }) {
  if (error) {
    return (
      <p role="alert" className="mt-4 font-medium text-red-700">
        {toMessage(error)}
      </p>
    );
  }
  return <p className="mt-4">Loading...</p>;
}
