import { useEffect, useState } from 'react';

import { apiRequest } from '../api/apiClient';

const NOTHING = {};

/**
 * Loads data from the backend, and again when the path changes.
 *
 * @param {string | null} path - null = load nothing
 * @param {typeof apiRequest} [request] - authorizedRequest for data of the user
 * @returns {{ data?: any, error?: Error }} Both are empty while it is loading.
 */
export function useApi(path, request = apiRequest) {
  const [answer, setAnswer] = useState({ path: null });

  useEffect(() => {
    if (!path) {
      return undefined;
    }
    const controller = new AbortController();
    const save = (result) => {
      // WHY: a slow old answer must never replace the answer of the new path.
      if (!controller.signal.aborted) {
        setAnswer({ path, ...result });
      }
    };

    request(path, { signal: controller.signal }).then(
      (data) => save({ data }),
      (error) => save({ error }),
    );

    return () => controller.abort();
  }, [path, request]);

  // Until the new answer is here, the old one belongs to another path.
  return answer.path === path ? answer : NOTHING;
}
