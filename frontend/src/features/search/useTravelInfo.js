import { useApi } from '../../hooks/useApi';

/**
 * Loads what every search needs: the stations and the coach classes.
 *
 * @returns {{
 *   info?: {
 *     stations: { code: string, nameEn: string, nameBn: string }[],
 *     coachClasses: { code: string, displayName: string, description: string }[],
 *   },
 *   error?: Error,
 * }}
 */
export function useTravelInfo() {
  const stations = useApi('/stations');
  const classes = useApi('/coach-classes');

  if (!stations.data || !classes.data) {
    return { error: stations.error ?? classes.error };
  }
  return {
    info: {
      stations: stations.data.stations,
      coachClasses: classes.data.coachClasses,
    },
  };
}
