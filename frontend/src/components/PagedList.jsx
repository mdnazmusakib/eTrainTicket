import { useEffect, useRef, useState } from 'react';

import { authorizedRequest } from '../api/session';
import { useApi } from '../hooks/useApi';
import LoadState from './LoadState';

/**
 * A list that loads one part at a time. The button "Show more" opens the next
 * part below it.
 *
 * @param {object} props
 * @param {string} props.path - The API path. The answer is { [name]: rows, hasMore }.
 * @param {string} [props.filter] - The query of the list, without "after".
 * @param {string} props.name - Where the rows are in the answer.
 * @param {string} props.emptyText
 * @param {(row: { id: number }) => import('react').ReactNode} props.renderRow - A <li> with a key.
 * @param {number} [props.after] - The last row of the part above.
 */
export default function PagedList({ after, ...props }) {
  const { path, filter = '', name, emptyText, renderRow } = props;
  const list = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const query = new URLSearchParams(filter);
  if (after) {
    query.set('after', after);
  }
  const { data, error, reload } = useApi(`${path}?${query}`, authorizedRequest);
  const isNextPart = Boolean(after && data);

  useEffect(() => {
    // The clicked button is gone, so the new rows get the focus.
    if (isNextPart) {
      list.current.focus({ preventScroll: true });
    }
  }, [isNextPart]);

  if (!data) {
    return <LoadState error={error} onRetry={reload} />;
  }
  const rows = data[name];
  if (rows.length === 0) {
    return <p className="mt-4">{emptyText}</p>;
  }
  return (
    <>
      <ul ref={list} tabIndex={-1}>
        {rows.map(renderRow)}
      </ul>
      {data.hasMore &&
        (isOpen ? (
          <PagedList {...props} after={rows.at(-1).id} />
        ) : (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="mt-4 min-h-11 cursor-pointer rounded-md border border-slate-400 bg-white px-6 py-2 font-medium"
          >
            Show more
          </button>
        ))}
    </>
  );
}
