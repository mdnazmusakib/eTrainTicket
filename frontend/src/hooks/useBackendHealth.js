import { useEffect, useState } from 'react';

import { getHealth } from '../api/health.api';

/**
 * Checks the backend once, when the component appears on the page.
 *
 * @returns {'loading' | 'online' | 'offline'}
 */
export function useBackendHealth() {
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const health = await getHealth({ signal: controller.signal });
        setStatus(health.status === 'ok' ? 'online' : 'offline');
      } catch {
        // WHY this check: when we cancel the request ourselves, fetch also throws.
        // That does not mean the backend is offline.
        if (!controller.signal.aborted) {
          setStatus('offline');
        }
      }
    }

    checkHealth();

    // React runs this when the component leaves the page: cancel the unneeded request.
    return () => controller.abort();
  }, []);

  return status;
}
