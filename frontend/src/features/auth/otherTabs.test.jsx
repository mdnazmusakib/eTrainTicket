import { act, screen } from '@testing-library/react';

import { countCalls } from '../../../tests/fakeBackend';
import {
  PASSWORD,
  RAHIM,
  asGuest,
  asUser,
  clickButton,
  error,
  fill,
  heading,
  open,
  session,
} from '../../../tests/openApp';

const realFetch = global.fetch;
const KARIM = { ...RAHIM, id: 2, name: 'Karim Ahmed' };

/** The simulated browser has no BroadcastChannel. This one plays the other tabs. */
class FakeChannel {
  static current = null;

  sent = [];

  constructor() {
    FakeChannel.current = this;
  }

  postMessage(message) {
    this.sent.push(message);
  }

  close() {}
}

const otherTabSays = (data) =>
  act(async () => FakeChannel.current.onmessage({ data }));

describe('several tabs', () => {
  beforeEach(() => {
    window.BroadcastChannel = FakeChannel;
  });

  afterEach(() => {
    delete window.BroadcastChannel;
    global.fetch = realFetch;
  });

  it('goes to the login page when another tab logs out', async () => {
    open('/profile', asUser(RAHIM));
    await heading('Your profile');

    await otherTabSays('logout');

    expect(await heading('Log in')).toBeInTheDocument();
    expect(screen.queryByText(RAHIM.name)).toBeNull();
    // The other tab has already told the backend.
    expect(countCalls('/auth/logout')).toBe(0);
  });

  it('takes over the login of another tab', async () => {
    let isLoggedIn = false;
    open('/login', {
      'POST /auth/refresh': () =>
        isLoggedIn ? session(RAHIM) : error(401, 'No.'),
    });
    await heading('Log in');

    isLoggedIn = true;
    await otherTabSays('login');

    expect(await screen.findByText(RAHIM.name)).toBeInTheDocument();
  });

  it('changes the user when another tab logs in as someone else', async () => {
    let user = RAHIM;
    open('/', { 'POST /auth/refresh': () => session(user) });
    await screen.findByText(RAHIM.name);

    user = KARIM;
    await otherTabSays('login');

    expect(await screen.findByText(KARIM.name)).toBeInTheDocument();
  });

  it('tells the other tabs about a login and a logout', async () => {
    open('/login', {
      ...asGuest,
      'POST /auth/login': () => session(RAHIM),
      'POST /auth/logout': () => [204],
    });
    await heading('Log in');

    fill({ 'Mobile number': RAHIM.phone, Password: PASSWORD });
    clickButton('Log in');
    await screen.findByText(RAHIM.name);
    clickButton('Log out');
    await screen.findByRole('link', { name: 'Log in' });

    expect(FakeChannel.current.sent).toEqual(['login', 'logout']);
  });

  it('does not tell them when the logout failed', async () => {
    open('/', {
      ...asUser(RAHIM),
      'POST /auth/logout': () => error(500, 'Broken.'),
    });
    await screen.findByText(RAHIM.name);

    clickButton('Log out');
    await screen.findByRole('alert');

    expect(FakeChannel.current.sent).toEqual([]);
  });
});
