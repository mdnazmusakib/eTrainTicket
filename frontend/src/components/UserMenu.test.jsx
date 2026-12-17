import { screen } from '@testing-library/react';

import {
  RAHIM,
  asGuest,
  asUser,
  clickLink,
  heading,
  open,
} from '../../tests/openApp';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

describe('the messages in the header (Sakib, 2026-12-16)', () => {
  it('opens the SMS page next to the emails', async () => {
    open('/', {
      ...asUser(RAHIM),
      'GET /sms': () => [200, { messages: [] }],
    });
    await screen.findByText(RAHIM.name);
    expect(screen.getByRole('link', { name: 'Emails' })).toBeInTheDocument();

    clickLink('SMS');

    expect(await heading('SMS messages')).toBeInTheDocument();
  });

  it('shows none of them to a guest', async () => {
    open('/', asGuest);
    await screen.findByRole('link', { name: 'Log in' });

    expect(screen.queryByRole('link', { name: 'SMS' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Emails' })).toBeNull();
  });
});
