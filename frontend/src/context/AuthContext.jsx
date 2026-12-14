import { createContext, use, useEffect, useState } from 'react';

import * as authApi from '../api/auth.api';
import { onSessionEnd, refreshSession } from '../api/session';

const AuthContext = createContext(null);

const GUEST = { status: 'guest', user: null };

/** Tells the whole app who is logged in. */
export function AuthProvider({ children }) {
  // "loading" = we do not know yet. Without it, a logged-in user would see the
  // login page for a moment after each reload.
  const [session, setSession] = useState({ status: 'loading', user: null });

  useEffect(() => {
    const setGuest = () => setSession(GUEST);

    refreshSession().then(
      (user) => setSession({ status: 'loggedIn', user }),
      setGuest,
    );

    return onSessionEnd(setGuest);
  }, []);

  const value = {
    ...session,
    async login(input) {
      setSession({ status: 'loggedIn', user: await authApi.login(input) });
    },
    async logout() {
      await authApi.logout();
      setSession(GUEST);
    },
    async verifyEmail(code) {
      setSession({
        status: 'loggedIn',
        user: await authApi.verifyEmail(code),
      });
    },
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}

/**
 * @returns {{
 *   status: 'loading' | 'guest' | 'loggedIn',
 *   user: import('../api/auth.api').User | null,
 *   login: (input: { phone: string, password: string }) => Promise<void>,
 *   logout: () => Promise<void>,
 *   verifyEmail: (code: string) => Promise<void>,
 * }}
 */
export function useAuth() {
  return use(AuthContext);
}
