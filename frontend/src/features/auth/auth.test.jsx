import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { countCalls, fakeBackend } from '../../../tests/fakeBackend';
import { AuthProvider } from '../../context/AuthContext';
import AppRoutes from '../../routes/AppRoutes';

const realFetch = global.fetch;

const RAHIM = {
  id: 1,
  name: 'Rahim Uddin',
  email: 'rahim@example.com',
  phone: '01712345678',
  role: 'USER',
  isVerified: true,
};
const UNVERIFIED = { ...RAHIM, isVerified: false };
const PASSWORD = 'river-boat-42';

const session = (user) => [200, { accessToken: `token-${user.id}`, user }];
const error = (status, message, details) => [
  status,
  { error: { code: 'TEST', message, details } },
];
const asGuest = { 'POST /auth/refresh': () => error(401, 'Please log in.') };
const asUser = (user) => ({ 'POST /auth/refresh': () => session(user) });

/** Opens the whole app at this URL, with a fake backend. */
function open(url, routes) {
  fakeBackend({ 'GET /health': () => [200, { status: 'ok' }], ...routes });
  render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const heading = (name) => screen.findByRole('heading', { name });
const clickButton = (name) =>
  fireEvent.click(screen.getByRole('button', { name }));
const clickLink = (name) => fireEvent.click(screen.getByRole('link', { name }));
/** @param {Record<string, string>} values label -> text */
function fill(values) {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}
const fillLogin = (password = PASSWORD) =>
  fill({ 'Mobile number': RAHIM.phone, Password: password });
const fillRegister = () =>
  fill({
    'Full name': RAHIM.name,
    Email: RAHIM.email,
    'Mobile number': RAHIM.phone,
    'NID number': '1234567890',
    Password: PASSWORD,
  });

afterEach(() => {
  global.fetch = realFetch;
});

describe('login', () => {
  it('logs in and shows the name in the header', async () => {
    const onLogin = jest.fn(() => session(RAHIM));
    open('/login', { ...asGuest, 'POST /auth/login': onLogin });
    await heading('Log in');

    fillLogin();
    clickButton('Log in');

    expect(await screen.findByText(RAHIM.name)).toBeInTheDocument();
    expect(await heading('Train tickets, made simple')).toBeInTheDocument();
    expect(onLogin.mock.calls[0][0].body).toEqual({
      phone: RAHIM.phone,
      password: PASSWORD,
    });
  });

  it('shows the error of the backend and keeps the typed values', async () => {
    open('/login', {
      ...asGuest,
      'POST /auth/login': () => error(401, 'The password is wrong.'),
    });
    await heading('Log in');

    fillLogin();
    clickButton('Log in');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The password is wrong.',
    );
    expect(screen.getByLabelText('Mobile number')).toHaveValue(RAHIM.phone);
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  it('says when the server does not answer', async () => {
    open('/login', {
      ...asGuest,
      'POST /auth/login': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await heading('Log in');

    fillLogin();
    clickButton('Log in');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The server does not answer.',
    );
  });

  it('sends the form only once after two clicks', async () => {
    open('/login', {
      ...asGuest,
      'POST /auth/login': () => new Promise(() => {}),
    });
    await heading('Log in');

    fillLogin();
    clickButton('Log in');
    clickButton('Please wait...');

    expect(countCalls('/auth/login')).toBe(1);
  });

  it('sends nothing while a field is empty', async () => {
    open('/login', asGuest);
    await heading('Log in');

    clickButton('Log in');

    expect(countCalls('/auth/login')).toBe(0);
  });

  it('does not show the login page to a logged-in user', async () => {
    open('/login', asUser(RAHIM));

    expect(await heading('Train tickets, made simple')).toBeInTheDocument();
  });
});

describe('register', () => {
  it('creates the account, logs in and asks for the code', async () => {
    const onRegister = jest.fn(() => [201, { user: UNVERIFIED }]);
    open('/register', {
      ...asGuest,
      'POST /auth/register': onRegister,
      'POST /auth/login': () => session(UNVERIFIED),
    });
    await heading('Create an account');

    fillRegister();
    clickButton('Create account');

    expect(await heading('Verify your email')).toBeInTheDocument();
    expect(screen.getByText(RAHIM.email)).toBeInTheDocument();
    expect(onRegister.mock.calls[0][0].body).toEqual({
      name: RAHIM.name,
      email: RAHIM.email,
      phone: RAHIM.phone,
      nid: '1234567890',
      password: PASSWORD,
    });
  });

  it('shows the error next to the right field', async () => {
    open('/register', {
      ...asGuest,
      'POST /auth/register': () =>
        error(409, 'This phone is already registered.', {
          phone: 'is already registered',
        }),
    });
    await heading('Create an account');

    fillRegister();
    clickButton('Create account');

    await screen.findByRole('alert');
    expect(screen.getByLabelText('Mobile number')).toHaveAccessibleDescription(
      'is already registered',
    );
    expect(screen.getByLabelText('Mobile number')).toBeInvalid();
    expect(screen.getByLabelText('Email')).toBeValid();
  });

  it('goes to the login page when only the login fails', async () => {
    open('/register', {
      ...asGuest,
      'POST /auth/register': () => [201, { user: UNVERIFIED }],
      'POST /auth/login': () => error(429, 'Too many tries.'),
    });
    await heading('Create an account');

    fillRegister();
    clickButton('Create account');

    expect(
      await screen.findByText('Your account is ready. Please log in.'),
    ).toBeInTheDocument();
  });
});

describe('email code', () => {
  it('accepts the right code', async () => {
    const onVerify = jest.fn(() => [200, { user: RAHIM }]);
    open('/verify-email', {
      ...asUser(UNVERIFIED),
      'POST /auth/verify-email': onVerify,
    });
    await heading('Verify your email');

    fill({ Code: '123456' });
    clickButton('Verify');

    expect(await heading('Your email is verified')).toBeInTheDocument();
    expect(onVerify.mock.calls[0][0]).toEqual({
      body: { code: '123456' },
      token: 'token-1',
    });
    expect(screen.queryByRole('link', { name: 'Verify email' })).toBeNull();
  });

  it('shows a wrong code', async () => {
    open('/verify-email', {
      ...asUser(UNVERIFIED),
      'POST /auth/verify-email': () => error(400, 'The code is wrong.'),
    });
    await heading('Verify your email');

    fill({ Code: '123456' });
    clickButton('Verify');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The code is wrong.',
    );
  });

  it('sends a new code', async () => {
    open('/verify-email', {
      ...asUser(UNVERIFIED),
      'POST /auth/verify-email/resend': () => [204],
    });
    await heading('Verify your email');

    clickButton('Send a new code');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'We sent a new code.',
    );
  });

  it('says how long to wait after too many codes', async () => {
    open('/verify-email', {
      ...asUser(UNVERIFIED),
      'POST /auth/verify-email/resend': () =>
        error(429, 'Too many tries. Please wait 60 seconds.'),
    });
    await heading('Verify your email');

    clickButton('Send a new code');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Please wait 60 seconds.',
    );
  });

  it('opens the login page when the login has ended', async () => {
    let refreshes = 0;
    open('/verify-email', {
      'POST /auth/refresh': () => {
        refreshes += 1;
        return refreshes === 1 ? session(UNVERIFIED) : error(401, 'No.');
      },
      'POST /auth/verify-email': () => error(401, 'No.'),
    });
    await heading('Verify your email');

    fill({ Code: '123456' });
    clickButton('Verify');

    expect(await heading('Log in')).toBeInTheDocument();
  });
});

describe('logout', () => {
  it('logs out and opens the home page', async () => {
    open('/verify-email', {
      ...asUser(RAHIM),
      'POST /auth/logout': () => [204],
    });
    await heading('Your email is verified');

    clickButton('Log out');

    expect(
      await screen.findByRole('link', { name: 'Log in' }),
    ).toBeInTheDocument();
    expect(await heading('Train tickets, made simple')).toBeInTheDocument();
  });

  it('stays logged in and says so when the server does not answer', async () => {
    open('/', {
      ...asUser(RAHIM),
      'POST /auth/logout': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await screen.findByText(RAHIM.name);

    clickButton('Log out');

    expect(await screen.findByRole('alert')).toHaveTextContent('Logout failed');
    expect(screen.getByText(RAHIM.name)).toBeInTheDocument();
  });
});

describe('protected pages', () => {
  it('asks a guest to log in, and then opens the wanted page', async () => {
    const tte = { ...RAHIM, role: 'TTE' };
    open('/tte', { ...asGuest, 'POST /auth/login': () => session(tte) });
    await heading('Log in');

    fillLogin();
    clickButton('Log in');

    expect(await heading('TTE portal')).toBeInTheDocument();
  });

  it.each([
    ['ORGANIZER', 'Organizer portal'],
    ['COUNTER_STAFF', 'Counter portal'],
    ['TTE', 'TTE portal'],
  ])('%s finds the own page in the header', async (role, title) => {
    open('/', asUser({ ...RAHIM, role }));
    await screen.findByText(RAHIM.name);

    clickLink(title);

    expect(await heading(title)).toBeInTheDocument();
  });

  it.each([
    ['USER', '/organizer'],
    ['TTE', '/counter'],
    ['COUNTER_STAFF', '/tte'],
  ])('%s cannot open %s', async (role, url) => {
    open(url, asUser({ ...RAHIM, role }));

    expect(await heading('No access')).toBeInTheDocument();
  });

  it('shows "Loading" and not the login page until the answer is there', async () => {
    open('/verify-email', {
      'POST /auth/refresh': () => new Promise(() => {}),
    });

    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Log in' })).toBeNull();
  });
});
