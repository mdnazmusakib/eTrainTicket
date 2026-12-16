import { globSync } from 'node:fs';
import path from 'node:path';

import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AuthProvider } from '../src/context/AuthContext';
import AppRoutes from '../src/routes/AppRoutes';
import { fakeBackend } from './fakeBackend';
import { travelRoutes } from './travelData';

// The app loads each page when it is needed. WHY all of them here, before the tests:
// the first load translates the file, and on a slow PC that takes longer than a
// test waits for a heading.
const FEATURES = path.join(__dirname, '../src/features');
globSync('**/*Page.jsx', { cwd: FEATURES }).forEach((file) =>
  require(path.join(FEATURES, file)),
);

/** A fictional user, as the backend sends it. */
export const RAHIM = {
  id: 1,
  name: 'Rahim Uddin',
  email: 'rahim@example.com',
  phone: '01712345678',
  role: 'USER',
  isVerified: true,
};
export const PASSWORD = 'river-boat-42';

// Answers for fakeBackend.
export const session = (user) => [
  200,
  { accessToken: `token-${user.id}`, user },
];
export const error = (status, message, details) => [
  status,
  { error: { code: 'TEST', message, details } },
];
export const asGuest = {
  'POST /auth/refresh': () => error(401, 'Please log in.'),
};
export const asUser = (user) => ({ 'POST /auth/refresh': () => session(user) });

/** Opens the whole app at this URL, with a fake backend. */
export function open(url, routes) {
  fakeBackend({
    'GET /health': () => [200, { status: 'ok' }],
    ...travelRoutes,
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

// What a user does. "within" is a part of the page; without it, the whole page.
export const heading = (name) => screen.findByRole('heading', { name });
export const clickButton = (name, within = screen) =>
  fireEvent.click(within.getByRole('button', { name }));
export const clickLink = (name) =>
  fireEvent.click(screen.getByRole('link', { name }));

/** @param {Record<string, string>} values label -> text */
export function fill(values, within = screen) {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(within.getByLabelText(label), { target: { value } });
  }
}
