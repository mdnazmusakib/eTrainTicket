import { useTravelInfo } from './useTravelInfo';

/**
 * Codes -> the names that people read.
 *
 * @returns {{
 *   names?: (journey: { from: string, to: string, class: string }) => { from: string, to: string, className: string },
 *   error?: Error,
 * }} names is empty while the lists are loading
 */
export function useNames() {
  const { info, error } = useTravelInfo();
  if (!info) {
    return { error };
  }

  const stationOf = (code) =>
    info.stations.find((station) => station.code === code)?.nameEn ?? code;
  const classOf = (code) =>
    info.coachClasses.find((one) => one.code === code)?.displayName ?? code;

  return {
    names: ({ from, to, class: classCode }) => ({
      from: stationOf(from),
      to: stationOf(to),
      className: classOf(classCode),
    }),
  };
}
