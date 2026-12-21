import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AuthProvider } from '../context/AuthContext';
import AppRoutes from './AppRoutes';

const realFetch = global.fetch;

beforeEach(() => {
  // Never finishes: these tests check which page opens, not what the backend answers.
  global.fetch = jest.fn(() => new Promise(() => {}));
});

afterEach(() => {
  global.fetch = realFetch;
});

/** Renders the app as if the user had opened this URL. */
function renderAt(url) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('AppRoutes', () => {
  it('shows the home page at /', () => {
    renderAt('/');

    expect(
      screen.getByRole('heading', { name: 'Train tickets, made simple' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Page not found')).not.toBeInTheDocument();
  });

  it('shows "Page not found" for an unknown URL, with a link home', () => {
    renderAt('/does-not-exist');

    expect(
      screen.getByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to the home page' }),
    ).toHaveAttribute('href', '/');
  });
});
