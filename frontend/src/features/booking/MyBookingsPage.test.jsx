import { fireEvent, screen, within } from '@testing-library/react';

import {
  BOOKING,
  PAID,
  PNR,
  createList,
  createRefund,
} from '../../../tests/bookingData';
import { wait } from '../../../tests/clock';
import { countCalls } from '../../../tests/fakeBackend';
import {
  RAHIM,
  asUser,
  clickButton,
  error,
  heading,
  open,
} from '../../../tests/openApp';

const realFetch = global.fetch;
const MINUTE = 60_000;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-14T06:00:00Z') });
});

afterEach(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
});

/** Opens the list. Change "list" of the result to change the server. */
function openList(change, routes) {
  const backend = { list: createList(change) };
  open('/bookings', {
    ...asUser(RAHIM),
    'GET /bookings': () => [200, backend.list],
    ...routes,
  });
  return backend;
}
/** The part of the page with this heading. */
const getPart = async (name) =>
  within((await heading(name)).closest('section'));

describe('MyBookingsPage (R21.3)', () => {
  it('shows a paid journey with its PNR and the way to the ticket', async () => {
    openList({ upcoming: [PAID] });

    const upcoming = await getPart('Upcoming');

    expect(
      upcoming.getByRole('link', { name: 'Subarna Express (701)' }),
    ).toHaveAttribute('href', '/bookings/9');
    expect(
      upcoming.getByText('Chattogram to Dhaka, Sun, 20 Dec 2026, 07:00'),
    ).toBeInTheDocument();
    expect(upcoming.getByText(/JA-55, NEO-55/)).toHaveTextContent(
      'Snigdha: JA-55, NEO-55, ৳1,710',
    );
    expect(upcoming.getByText(PNR)).toBeInTheDocument();
    expect(upcoming.getByRole('link', { name: 'View ticket' })).toHaveAttribute(
      'href',
      '/bookings/9/ticket',
    );
    expect(
      screen.getByText('You can still book 2 seats today.'),
    ).toBeInTheDocument();
  });

  it('keeps upcoming and past journeys apart', async () => {
    openList({ upcoming: [PAID], past: [{ ...PAID, id: 5 }] });

    const past = await getPart('Past and refunded');

    expect(past.getAllByRole('listitem')).toHaveLength(1);
    expect(past.getByRole('link', { name: /Subarna/ })).toHaveAttribute(
      'href',
      '/bookings/5',
    );
  });

  describe('seats that are not paid yet', () => {
    it('are a message with the time that is left, and no booking', async () => {
      openList({ open: [BOOKING] });

      const message = await getPart('Complete your payment');

      expect(message.getByRole('timer')).toHaveTextContent('8:00');
      expect(
        message.getByText('Subarna Express (701), JA-55, NEO-55'),
      ).toBeInTheDocument();
      expect(message.getByRole('link', { name: 'Continue' })).toHaveAttribute(
        'href',
        '/bookings/9',
      );
      expect(screen.queryByRole('listitem')).toBeNull();
      await wait(MINUTE);
      expect(message.getByRole('timer')).toHaveTextContent('7:00');
    });

    it('go away by themselves when the time is over', async () => {
      const later = { ...BOOKING, id: 10 };
      const backend = openList({
        open: [{ ...BOOKING, remainingMs: 3_000 }, later],
      });
      await screen.findAllByText('Complete your payment');
      backend.list = createList({ open: [later] });

      await wait(2_900);
      expect(screen.getAllByText('Complete your payment')).toHaveLength(2);
      await wait(300);

      expect(screen.getAllByText('Complete your payment')).toHaveLength(1);
      expect(screen.queryByText('The time is over')).toBeNull();
    });

    it('say that we are asking the payment company', async () => {
      openList({
        open: [
          { ...BOOKING, status: 'EXPIRED', payment: 'PENDING', remainingMs: 0 },
        ],
      });

      const message = await getPart("We're confirming your payment");

      expect(message.getByRole('link', { name: 'Details' })).toHaveAttribute(
        'href',
        '/bookings/9',
      );
      expect(screen.queryByRole('timer')).toBeNull();
    });
  });

  it.each([
    ['the user comes back to the window', () => fireEvent.focus(window)],
    [
      'the tab is visible again',
      () => fireEvent(document, new Event('visibilitychange')),
    ],
    ['the internet is back', () => fireEvent(window, new Event('online'))],
  ])('loads again when %s', async (_, happen) => {
    const backend = openList({ open: [BOOKING] });
    await heading('Complete your payment');
    backend.list = createList({ upcoming: [PAID] });

    happen();

    expect(await screen.findByText(PNR)).toBeInTheDocument();
    expect(screen.queryByText('Complete your payment')).toBeNull();
  });

  it('shows a refund, without a ticket', async () => {
    openList({
      past: [
        {
          ...BOOKING,
          status: 'CANCELLED',
          remainingMs: 0,
          refunds: [createRefund()],
        },
      ],
    });

    expect(
      await screen.findByText('Released. Your refund is on its way: ৳1,710'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View ticket' })).toBeNull();
  });

  it('shows a cancelled ticket with the money that came back', async () => {
    openList({
      past: [
        {
          ...PAID,
          status: 'CANCELLED',
          cancellation: null,
          feedback: { phase: 'NONE', stars: null },
          refunds: [
            createRefund({ status: 'PAID', amountPaisa: 31_590 }),
            createRefund({ reason: 'SECOND_PAYMENT' }),
          ],
        },
      ],
    });

    expect(
      await screen.findByText(
        'Cancelled. Your refund is on its way: ৳1,710. Your refund is paid: ৳315.90',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Cancel ticket' })).toBeNull();
  });

  describe('cancel a ticket (R21.4)', () => {
    it('is a link at an upcoming ticket', async () => {
      openList({ upcoming: [PAID] });

      expect(
        await screen.findByRole('link', { name: 'Cancel ticket' }),
      ).toHaveAttribute('href', '/bookings/9/cancel');
    });

    it.each([
      ['TOO_LATE', 'It is too late to cancel this ticket.'],
      ['NO_REFUNDS', 'Tickets for this holiday train are not refundable.'],
    ])('says why it is not possible: %s', async (phase, text) => {
      openList({ upcoming: [{ ...PAID, cancellation: { phase } }] });

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Cancel ticket' })).toBeNull();
    });

    it('is no topic after the journey', async () => {
      openList({
        past: [
          {
            ...PAID,
            cancellation: { phase: 'TOO_LATE' },
            feedback: { phase: 'OPEN', stars: null },
          },
        ],
      });

      await screen.findByRole('link', { name: 'Rate this journey' });
      expect(screen.queryByText(/cancel/i)).toBeNull();
    });
  });

  it('says when there are none', async () => {
    openList();

    expect(
      await screen.findByText(/You have no upcoming journeys/),
    ).toBeInTheDocument();
    expect(screen.getByText('Nothing here yet.')).toBeInTheDocument();
  });

  describe('many past journeys', () => {
    const pastWith = (...ids) => ids.map((id) => ({ ...PAID, id }));
    const getIds = () =>
      screen
        .getAllByRole('link', { name: /Subarna/ })
        .map((link) => Number(link.getAttribute('href').split('/').at(-1)));

    it('shows more after a click, and moves the focus there', async () => {
      openList(
        { past: pastWith(9, 8), hasMorePast: true },
        {
          'GET /bookings/past?after=8': () => [
            200,
            { past: pastWith(7, 6), hasMorePast: true },
          ],
          'GET /bookings/past?after=6': () => [
            200,
            { past: pastWith(5), hasMorePast: false },
          ],
        },
      );
      await heading('Past and refunded');
      expect(getIds()).toEqual([9, 8]);

      clickButton('Show more');
      await wait(0);
      expect(getIds()).toEqual([9, 8, 7, 6]);
      expect(document.activeElement).toContainElement(
        screen.getAllByRole('link', { name: /Subarna/ })[2],
      );
      clickButton('Show more');
      await wait(0);

      expect(getIds()).toEqual([9, 8, 7, 6, 5]);
      expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    });

    it('misses no row when a journey ends in the meantime', async () => {
      const backend = openList(
        { past: pastWith(9, 8), hasMorePast: true },
        {
          'GET /bookings/past?after=8': () => [
            200,
            { past: pastWith(7), hasMorePast: false },
          ],
          'GET /bookings/past?after=9': () => [
            200,
            { past: pastWith(8, 7), hasMorePast: false },
          ],
        },
      );
      await heading('Past and refunded');
      clickButton('Show more');
      await wait(0);
      backend.list = createList({ past: pastWith(10, 9), hasMorePast: true });

      fireEvent.focus(window);
      await wait(0);

      expect(getIds()).toEqual([10, 9, 8, 7]);
    });

    it('offers a new try when the next ones do not come', async () => {
      let isDown = true;
      openList(
        { past: pastWith(9), hasMorePast: true },
        {
          'GET /bookings/past': () =>
            isDown
              ? error(500, 'Something went wrong.')
              : [200, { past: pastWith(8), hasMorePast: false }],
        },
      );
      await heading('Past and refunded');
      clickButton('Show more');
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(getIds()).toEqual([9]);

      isDown = false;
      clickButton('Try again');
      await wait(0);

      expect(getIds()).toEqual([9, 8]);
      expect(countCalls('/bookings/past?after=9')).toBe(2);
    });
  });

  it('says why the railway has cancelled a train (R22.11)', async () => {
    const cancelled = {
      ...PAID,
      status: 'CANCELLED',
      cancellation: null,
      trip: { ...PAID.trip, cancelReason: 'Flood near Feni' },
    };
    const byRailway = createRefund({ reason: 'CANCELLED_BY_RAILWAY' });
    // This user was faster than the railway, and has paid the deduction.
    const byUser = createRefund({
      reason: 'CANCELLED_BY_USER',
      amountPaisa: 150_300,
    });
    openList({
      past: [
        { ...cancelled, refunds: [byRailway] },
        { ...cancelled, id: 10, refunds: [byUser] },
      ],
    });
    await heading('My bookings');

    const [first, second] = (
      await screen.findAllByText(/Your refund is on its way/)
    ).map((text) => text.closest('li'));

    expect(first).toHaveTextContent(
      'Cancelled by the railway. Your refund is on its way: ৳1,710',
    );
    expect(first).toHaveTextContent('Reason: Flood near Feni');
    expect(second).toHaveTextContent(
      'Cancelled. Your refund is on its way: ৳1,503',
    );
    expect(second).not.toHaveTextContent('Reason');
  });
});
