import { fireEvent, screen, waitFor } from '@testing-library/react';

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

// Jest knows no CSS, so a closed menu is not hidden here: aria-expanded says if it
// is open. e2e/tests/home.spec.js checks in a real browser that people see it.
const menu = () => screen.getByRole('button', { name: 'Menu' });
const account = () =>
  screen.findByRole('button', { name: `Account of ${RAHIM.name}` });
const expectOpen = (button, isOpen) =>
  expect(button).toHaveAttribute('aria-expanded', String(isOpen));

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

describe('opening and closing a menu', () => {
  it('a click opens it, the next click closes it', async () => {
    open('/', asUser(RAHIM));
    const button = await account();
    expectOpen(button, false);

    fireEvent.click(button);
    expectOpen(button, true);

    fireEvent.click(button);
    expectOpen(button, false);
  });

  it('Escape closes it, and the keyboard is on its button again', async () => {
    open('/', asUser(RAHIM));
    const button = await account();
    fireEvent.click(button);
    screen.getByRole('link', { name: 'Emails' }).focus();

    fireEvent.keyDown(document.activeElement, { key: 'Escape' });

    expectOpen(button, false);
    expect(button).toHaveFocus();
  });

  it('a click next to it closes it, a click in it does not', async () => {
    open('/', asUser(RAHIM));
    const button = await account();
    fireEvent.click(button);

    fireEvent.pointerDown(screen.getByRole('link', { name: 'Emails' }));
    expectOpen(button, true);

    fireEvent.pointerDown(screen.getByRole('main'));
    expectOpen(button, false);
  });

  it('the Tab key closes it when it leaves the menu', async () => {
    open('/', asUser(RAHIM));
    const button = await account();
    fireEvent.click(button);

    fireEvent.focusIn(await screen.findByLabelText('From'));

    expectOpen(button, false);
  });

  it('a new page closes the menu of the phone', async () => {
    open('/', asGuest);
    fireEvent.click(menu());
    expectOpen(menu(), true);

    clickLink('Verify ticket');

    await waitFor(() => expectOpen(menu(), false));
  });

  it('marks the link of the current page', async () => {
    open('/trains', { ...asGuest, 'GET /trains': () => [200, { trains: [] }] });

    expect(
      await screen.findByRole('link', { name: 'Train information' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByRole('link', { name: 'Verify ticket' }),
    ).not.toHaveAttribute('aria-current');
  });
});
