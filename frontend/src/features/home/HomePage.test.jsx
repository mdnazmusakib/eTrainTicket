import { screen } from '@testing-library/react';

import { asGuest, open } from '../../../tests/openApp';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

describe('HomePage', () => {
  it('shows a guest the way to the login, and no status of the backend', async () => {
    open('/', asGuest);

    expect(
      await screen.findByRole('link', { name: 'Log in to search' }),
    ).toHaveAttribute('href', '/login');
    expect(screen.queryByText(/backend/i)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says "Loading..." while a sleeping server wakes up', () => {
    open('/', { 'POST /auth/refresh': () => new Promise(() => {}) });

    expect(screen.getByRole('status')).toHaveTextContent('Loading...');
    expect(screen.queryByRole('link', { name: 'Log in to search' })).toBeNull();
  });
});
