import { fireEvent, screen, within } from '@testing-library/react';

import {
  RAHIM,
  asGuest,
  asUser,
  clickButton,
  clickLink,
  error,
  heading,
  open,
} from '../../../tests/openApp';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

const createEmail = (changes) => ({
  id: 5,
  toEmail: 'rahim@example.com',
  subject: 'Your ticket: Subarna Express (701)',
  text: 'Hello Rahim,\n\nOpen it: http://localhost:5173/bookings/9/ticket\n\nBye',
  status: 'SENT',
  createdAt: '2026-12-14T20:30:00.000Z',
  ...changes,
});

/** Opens the page. "waiting" and "emails" are the answers of the backend. */
async function openEmails({ emails = [], waiting = [], ...routes }) {
  open('/email', {
    ...asUser(RAHIM),
    'GET /emails/waiting': () => [200, { emails: waiting }],
    'GET /emails?': () => [200, { emails, hasMore: false }],
    ...routes,
  });
  await heading('Emails');
}

describe('EmailPage', () => {
  it('shows an email with the time in Bangladesh, and opens its text', async () => {
    await openEmails({ emails: [createEmail()] });

    const subject = await screen.findByText(
      'Your ticket: Subarna Express (701)',
    );
    // 20:30 in UTC is already the next day in Dhaka.
    expect(
      screen.getByText('Sent to rahim@example.com, 15 Dec 2026, 02:30'),
    ).toBeVisible();
    const link = screen.getByText('http://localhost:5173/bookings/9/ticket');
    expect(link).not.toBeVisible();

    fireEvent.click(subject);

    expect(link).toBeVisible();
    expect(link).toHaveAttribute(
      'href',
      'http://localhost:5173/bookings/9/ticket',
    );
    expect(screen.getByText(/Hello Rahim/)).toHaveTextContent(/Bye$/);
  });

  it('shows the text as text, and makes links only from web addresses', async () => {
    await openEmails({
      emails: [
        createEmail({
          text: '<img src="x" alt="bad"> javascript:alert(1) <a href="/x">click</a>',
        }),
      ],
    });

    fireEvent.click(await screen.findByText(/^Your ticket/));

    const row = within(screen.getByRole('listitem'));
    expect(row.getByText(/<img src="x" alt="bad"> javascript/)).toBeVisible();
    expect(row.queryByRole('img')).toBeNull();
    expect(row.queryByRole('link')).toBeNull();
  });

  it('says when an email could not be sent', async () => {
    await openEmails({ emails: [createEmail({ status: 'FAILED' })] });

    expect(await screen.findByText('Could not be sent')).toBeVisible();
  });

  it('shows what goes out later', async () => {
    await openEmails({
      waiting: [
        {
          id: 5,
          toEmail: 'rahim@example.com',
          subject: 'How was your journey?',
          sendAfter: '2026-12-20T06:10:00.000Z',
        },
      ],
    });

    const part = within(
      await screen.findByRole('region', { name: 'Not sent yet' }),
    );
    expect(part.getByText('How was your journey?')).toBeVisible();
    expect(
      part.getByText('Goes to rahim@example.com, 20 Dec 2026, 12:10'),
    ).toBeVisible();
  });

  it('says when there is nothing', async () => {
    await openEmails({});

    expect(
      screen.getByText(/^Showing emails from the last 3 days\./),
    ).toBeVisible();
    expect(
      await screen.findByText('No emails in the last 3 days.'),
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Not sent yet' })).toBeNull();
  });

  it('shows older emails below, and moves the focus to them', async () => {
    await openEmails({
      'GET /emails?': () => [200, { emails: [createEmail()], hasMore: true }],
      'GET /emails?after=5': () => [
        200,
        { emails: [createEmail({ id: 4, subject: 'Older' })], hasMore: false },
      ],
    });
    await screen.findByText(/^Your ticket/);

    clickButton('Show more');

    expect(await screen.findByText('Older')).toBeVisible();
    expect(screen.getAllByRole('list').at(-1)).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says when they cannot be loaded', async () => {
    await openEmails({ 'GET /emails?': () => error(500, 'Broken.') });

    expect(await screen.findByRole('alert')).toHaveTextContent('Broken.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('is in the menu of every user', async () => {
    open('/', {
      ...asUser(RAHIM),
      'GET /emails/waiting': () => [200, { emails: [] }],
      'GET /emails?': () => [200, { emails: [], hasMore: false }],
    });
    await screen.findByRole('link', { name: 'Emails' });

    clickLink('Emails');

    expect(await heading('Emails')).toBeInTheDocument();
  });

  it('needs a login', async () => {
    open('/email', asGuest);

    expect(await heading('Log in')).toBeInTheDocument();
  });
});
