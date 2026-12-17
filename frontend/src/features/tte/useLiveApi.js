import { useEffect } from 'react';

import { authorizedRequest } from '../../api/session';
import { useApi } from '../../hooks/useApi';
import { useReturn } from '../../hooks/useReturn';

/** The trains move, and passengers pay online, so the page looks again. */
const LOOK_AGAIN_MS = 20_000;

/**
 * Like useApi for a logged-in user, but it asks again every 20 seconds.
 *
 * @param {string | null} path
 */
export function useLiveApi(path) {
  const answer = useApi(path, authorizedRequest);
  const { reload } = answer;
  useReturn(reload);

  useEffect(() => {
    const timer = setInterval(reload, LOOK_AGAIN_MS);

    return () => clearInterval(timer);
  }, [reload]);

  return answer;
}
