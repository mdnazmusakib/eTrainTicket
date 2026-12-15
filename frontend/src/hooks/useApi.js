import { useCallback, useEffect, useState } from 'react';

import { apiRequest } from '../api/apiClient';

/**
 * Loads data from the backend, and again when the path changes.
 *
 * @param {string | null} path - null = load nothing
 * @param {typeof apiRequest} [request] - authorizedRequest for data of the user
 * @returns {{ data?: any, error?: Error, lastData?: any, reload: () => void }}
 *   data and error are empty while a new path is loading. lastData is still the
 *   old data then. reload asks again, and keeps the data until the answer is here.
 */
export function useApi(path, request = apiRequest) {
  const [answer, setAnswer] = useState({ path: null });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((old) => old + 1), []);

  useEffect(() => {
    if (!path) {
      return undefined;
    }
    const controller = new AbortController();
    const save = (result) => {
      // WHY: a slow old answer must never replace the answer of the new path.
      if (!controller.signal.aborted) {
        setAnswer((old) => ({
          path,
          // A failed reload keeps the data. An old picture is better than none.
          data: old.path === path ? old.data : undefined,
          ...result,
        }));
      }
    };

    request(path, { signal: controller.signal }).then(
      (data) => save({ data }),
      (error) => save({ error }),
    );

    return () => controller.abort();
  }, [path, request, version]);

  // Until the new answer is here, the old one belongs to another path.
  const { data, error } = answer.path === path ? answer : {};
  return { data, error, lastData: answer.data, reload };
}
