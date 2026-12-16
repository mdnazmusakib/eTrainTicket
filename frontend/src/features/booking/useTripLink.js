import { useParams, useSearchParams } from 'react-router';

import { useTravelInfo } from '../search/useTravelInfo';

/**
 * Reads the train and the two stations from the address of the seat page or the
 * standing page. People can change an address, so everything is checked.
 *
 * @returns {{
 *   info?: object,
 *   error?: Error,
 *   journey?: { tripId: number, from: object, to: object } | null,
 * }} info is empty while the lists are loading. journey is null for a wrong address.
 */
export function useTripLink() {
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const { info, error } = useTravelInfo();
  if (!info) {
    return { error };
  }

  const findStation = (name) =>
    info.stations.find(({ code }) => code === params.get(name));
  const from = findStation('from');
  const to = findStation('to');
  const isRight = /^[1-9]\d{0,9}$/.test(tripId) && from && to;

  return {
    info,
    journey: isRight ? { tripId: Number(tripId), from, to } : null,
  };
}
