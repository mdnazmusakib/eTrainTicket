import { act, screen } from '@testing-library/react';

import {
  RAHIM,
  asUser,
  clickButton,
  heading,
  open,
} from '../../../tests/openApp';
import { DAY_TRAIN } from '../../../tests/travelData';

const realFetch = global.fetch;
const MINUTE = 60_000;

const BOOKING = {
  id: 9,
  status: 'HELD',
  expiresAt: '2026-12-14T06:08:00.000Z',
  remainingMs: 8 * MINUTE,
  trip: { id: 1, train: DAY_TRAIN.train },
  class: 'SNIGDHA',
  from: 'CGP',
  to: 'DAC',
  departureAt: DAY_TRAIN.departureAt,
  arrivalAt: DAY_TRAIN.arrivalAt,
  seats: [
    { label: 'JA-55', coachId: 11, seatNumber: 55, farePaisa: 85_500 },
    { label: 'NEO-55', coachId: 12, seatNumber: 55, farePaisa: 85_500 },
  ],
  totalPaisa: 171_000,
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-14T06:00:00Z') });
});

afterEach(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
});

/** Opens the page. The backend keeps the booking, and changes it like the real one. */
function openBooking(change) {
  const backend = { booking: { ...BOOKING, ...change } };
  const set = (changes) => () => {
    backend.booking = { ...backend.booking, ...changes };
    return [200, { booking: backend.booking }];
  };
  open('/bookings/9', {
    ...asUser(RAHIM),
    'GET /bookings/9': () => [200, { booking: backend.booking }],
    'POST /bookings/9/payments': set({
      status: 'PENDING_PAYMENT',
      expiresAt: '2026-12-14T06:11:00.000Z',
      remainingMs: 10 * MINUTE,
    }),
    'POST /bookings/9/release': set({ status: 'CANCELLED', remainingMs: 0 }),
  });

  return backend;
}

const wait = (ms) => act(() => jest.advanceTimersByTimeAsync(ms));
const payButton = () =>
  screen.queryByRole('button', { name: 'Proceed to payment' });

describe('BookingPage (R3.2, R3.5, R10.2)', () => {
  it('shows train, coaches, seats, total, and the time that is left', async () => {
    openBooking();

    expect(await heading('Subarna Express (701)')).toBeInTheDocument();
    expect(screen.getByText('JA, NEO')).toBeInTheDocument();
    expect(screen.getByText('JA-55')).toBeInTheDocument();
    expect(screen.getByText('৳1,710')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('8:00');
    await wait(61_000);
    expect(screen.getByRole('timer')).toHaveTextContent('6:59');
  });

  it('shows the right time after the PC was asleep', async () => {
    openBooking();
    await heading('Subarna Express (701)');

    // The clock goes on, but no timer runs.
    jest.setSystemTime(Date.now() + 5 * MINUTE);
    await wait(1_000);

    expect(screen.getByRole('timer')).toHaveTextContent('2:59');
  });

  it('does not need the right clock on the PC of the user', async () => {
    jest.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    openBooking();

    expect(await screen.findByRole('timer')).toHaveTextContent('8:00');
  });

  it('gives 10 minutes when the payment starts (BR-09)', async () => {
    openBooking();
    await heading('Subarna Express (701)');
    await wait(MINUTE);

    clickButton('Proceed to payment');

    expect(await heading('Time left for the payment')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('10:00');
    expect(screen.getByText(/It comes in phase P5/)).toBeInTheDocument();
    expect(payButton()).toBeNull();
  });

  it('hides the payment button in the last 5 seconds', async () => {
    openBooking({ remainingMs: 8_000 });
    await heading('Subarna Express (701)');
    await wait(1_500);
    expect(payButton()).toBeInTheDocument();

    await wait(2_000);

    expect(payButton()).toBeNull();
    expect(screen.getByRole('button', { name: 'Release seats' })).toBeEnabled();
  });

  it('asks the server at 0, and offers to choose again', async () => {
    const backend = openBooking({ remainingMs: 3_000 });
    await heading('Subarna Express (701)');
    backend.booking = { ...BOOKING, status: 'EXPIRED', remainingMs: 0 };

    await wait(3_500);

    expect(await heading('The time is over')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Choose seats again' }),
    ).toHaveAttribute('href', '/trips/1/seats?from=CGP&to=DAC&class=SNIGDHA');
  });

  it('gives the seats back (R3.5)', async () => {
    openBooking();
    await heading('Subarna Express (701)');

    clickButton('Release seats');

    expect(await heading('Released')).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
  });
});

describe('MyBookingsPage', () => {
  const openList = (bookings) =>
    open('/bookings', {
      ...asUser(RAHIM),
      'GET /bookings': () => [200, { bookings, ticketsLeftToday: 2 }],
    });

  it('shows the bookings and the tickets that are left today (BR-08)', async () => {
    openList([BOOKING]);

    expect(await heading('My bookings')).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Subarna Express (701)' }),
    ).toHaveAttribute('href', '/bookings/9');
    expect(screen.getByText(/JA-55, NEO-55/)).toBeInTheDocument();
    expect(screen.getByText('Held for you')).toBeInTheDocument();
    expect(
      screen.getByText('You can still book 2 seats today.'),
    ).toBeInTheDocument();
  });

  it('says when there are none', async () => {
    openList([]);

    expect(
      await screen.findByText('You have no bookings yet.'),
    ).toBeInTheDocument();
  });
});
