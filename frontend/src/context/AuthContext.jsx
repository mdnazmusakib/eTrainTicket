import { createContext, use, useEffect, useRef, useState } from 'react';

import * as authApi from '../api/auth.api';
import { connectOtherTabs } from '../api/otherTabs';
import { forgetSession, onSessionEnd, refreshSession } from '../api/session';

const AuthContext = createContext(null);

const GUEST = { status: 'guest', user: null };

/** Tells the whole app who is logged in. */
export function AuthProvider({ children }) {
  // "loading" = we do not know yet. Without it, a logged-in user would see the
  // login page for a moment after each reload.
  const [session, setSession] = useState({ status: 'loading', user: null });
  const otherTabs = useRef(null);

  useEffect(() => {
    const setGuest = () => setSession(GUEST);
    // The browser shares the refresh cookie between all tabs, but not the memory.
    const loadSession = () =>
      refreshSession().then(
        (user) => setSession({ status: 'loggedIn', user }),
        setGuest,
      );

    loadSession();
    const tabs = connectOtherTabs({
      onLogin: loadSession,
      onLogout: () => forgetSession().then(setGuest),
    });
    otherTabs.current = tabs;
    const stopListening = onSessionEnd(setGuest);

    return () => {
      tabs.close();
      stopListening();
    };
  }, []);

  const updateUser = (user) => setSession({ status: 'loggedIn', user });

  const value = {
    ...session,
    updateUser,
    async login(input) {
      updateUser(await authApi.login(input));
      otherTabs.current.tell('login');
    },
    async logout() {
      await authApi.logout();
      setSession(GUEST);
      otherTabs.current.tell('logout');
    },
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}

/**
 * @returns {{
 *   status: 'loading' | 'guest' | 'loggedIn',
 *   user: import('../api/auth.api').User | null,
 *   updateUser: (user: import('../api/auth.api').User) => void,
 *   login: (input: { phone: string, password: string }) => Promise<void>,
 *   logout: () => Promise<void>,
 * }}
 */
export function useAuth() {
  return use(AuthContext);
}
