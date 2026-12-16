import { useLocation } from 'react-router';

/** The address of the counter pages, and of their data on the server. */
const COUNTER = '/counter';

/**
 * Who uses the search and the seat page now: a passenger, or counter staff who
 * sells for a customer (R1.8). The address says it.
 *
 * WHY: both choose a train and seats in the same way. Only the links, the data and
 * the last step are different, so we don't need these pages twice.
 *
 * @returns {'' | '/counter'} the first part of the links and of the data
 */
export function useSalesArea() {
  const { pathname } = useLocation();

  return pathname === COUNTER || pathname.startsWith(`${COUNTER}/`)
    ? COUNTER
    : '';
}
