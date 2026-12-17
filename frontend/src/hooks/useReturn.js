import { useEffect } from 'react';

/**
 * Calls onReturn when the user comes back: to the tab, to the window, or to the
 * internet. Much may have changed in between.
 *
 * WHY two events for the tab: "visibilitychange" does not come when two windows
 * are side by side, and "focus" does not always come when the tab changes. When
 * both come, useApi cancels the first request.
 *
 * @param {() => void} onReturn - Use a function that stays the same.
 */
export function useReturn(onReturn) {
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        onReturn();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onReturn);
    window.addEventListener('online', onReturn);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('online', onReturn);
    };
  }, [onReturn]);
}
