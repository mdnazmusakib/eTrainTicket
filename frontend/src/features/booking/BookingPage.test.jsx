import { act, fireEvent, screen } from '@testing-library/react';

import { countCalls } from '../../../tests/fakeBackend';
import {
  RAHIM,
  asUser,
  clickButton,
  error,
  heading,
  open,
} from '../../../tests/openApp';
import { DAY_TRAIN } from '../../../tests/travelData';
import { goTo } from '../../lib/goTo';

jest.mock('../../lib/goTo', () => ({ goTo: jest.fn() }));

const realFetch = global.fetch;
const MINUTE = 60_000;

const BOOKING = {
  id: 9,
  status: 'HELD',
  expiresAt: '2026-12-14T06:08:00.000Z',
  remainingMs: 8 * MINUTE,
  payRemainingMs: 8 * MINUTE,
  payment: null,
  paymentProvider: null,
  refunds: [],
  trip: { id: 1, train: DAY_TRAIN.train },
  class: 'SNIGDHA',
  from: 'CGP',
  to: 'DAC',
  departureAt: DAY_TRAIN.departureAt,
  arrivalAt: DAY_TRAIN.arrivalAt,
  seats: [
    {
      label: 'JA-55',
      coachId: 11,
      seatNumber: 55,
      farePaisa: 85_500,
      serviceChargePaisa: 2_000,
    },
    {
      label: 'NEO-55',
      coachId: 12,
      seatNumber: 55,
      farePaisa: 85_500,
      serviceChargePaisa: 2_000,
    },
  ],
  totalPaisa: 171_000,
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-14T06:00:00Z') });
});

afterEach(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
  goTo.mockClear();
});

/** Opens the page. The backend keeps the booking, and changes it like the real one. */
function openBooking(change, url = '/bookings/9') {
  const backend = {
    booking: { ...BOOKING, ...change },
    keys: [],
    chosen: [],
    providers: ['SSLCOMMERZ', 'SHURJOPAY'],
    unavailable: [],
  };
  const set = (changes) => () => {
    backend.booking = { ...backend.booking, ...changes };
    return [200, { booking: backend.booking }];
  };
  open(url, {
    ...asUser(RAHIM),
    'GET /bookings/9': () => [200, { booking: backend.booking }],
    'GET /payments/providers': () =>
      backend.list?.() ?? [
        200,
        { providers: backend.providers, unavailable: backend.unavailable },
      ],
    'POST /bookings/9/payments': ({ idempotencyKey, body }) => {
      backend.keys.push(idempotencyKey);
      backend.chosen.push(body.provider);
      return backend.pay?.() ?? [201, { paymentUrl: '/test-payment/abc' }];
    },
    'POST /bookings/9/release': set({
      status: 'CANCELLED',
      remainingMs: 0,
    }),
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
    // 2 x 835 + 2 x 20
    expect(screen.getByText('Fare for 2 seats')).toBeInTheDocument();
    expect(screen.getByText('৳1,670')).toBeInTheDocument();
    expect(screen.getByText('৳40')).toBeInTheDocument();
    expect(screen.getByText(/you get 2 more minutes, once/)).toBeVisible();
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

  it('hides the payment button in the last 5 seconds', async () => {
    openBooking({ remainingMs: 8_000, payRemainingMs: 8_000 });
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

describe('the payment (R10)', () => {
  const opened = () => heading('Subarna Express (701)');
  const startedTry = {
    remainingMs: 6 * MINUTE,
    payRemainingMs: 5 * MINUTE,
  };
  const waiting = {
    ...startedTry,
    status: 'PENDING_PAYMENT',
    payment: 'PENDING',
    paymentProvider: 'SSLCOMMERZ',
  };
  const BACK = '/bookings/9?payment=return';

  it('goes to the payment page, with a key (R10.3)', async () => {
    const backend = openBooking();
    await opened();

    clickButton('Proceed to payment');
    await wait(0);

    expect(goTo).toHaveBeenCalledWith('/test-payment/abc');
    expect(backend.keys).toEqual([expect.stringMatching(/^[\w-]{36}$/)]);
  });

  it('uses the same key after a lost answer, and a new one after a refusal', async () => {
    const backend = openBooking();
    await opened();
    const answers = [
      () => Promise.reject(new TypeError('no network')),
      () => error(503, 'The payment page does not answer right now.'),
    ];
    backend.pay = () => answers.shift()?.();

    clickButton('Proceed to payment');
    await wait(0);
    expect(screen.getByRole('alert')).toHaveTextContent('does not answer');
    clickButton('Proceed to payment');
    await wait(0);
    expect(goTo).not.toHaveBeenCalled();
    clickButton('Proceed to payment');
    await wait(0);

    const [first, second, third] = backend.keys;
    expect(second).toBe(first);
    expect(third).not.toBe(second);
    expect(goTo).toHaveBeenCalledTimes(1);
  });

  describe('a company that does not answer (BR-50)', () => {
    const radio = (name) => screen.getByRole('radio', { name });

    it('cannot be chosen after the failed try, and the other one is chosen', async () => {
      const backend = openBooking();
      await opened();
      backend.pay = () => {
        backend.unavailable = ['SSLCOMMERZ'];
        return error(503, 'SSLCommerz does not answer right now.');
      };
      clickButton('Proceed to payment');
      await wait(0);

      expect(screen.getByRole('alert')).toHaveTextContent('SSLCommerz does');
      expect(radio(/SSLCommerz.*Not available right now/)).toBeDisabled();
      expect(radio(/shurjoPay/)).toBeChecked();
      backend.pay = null;
      clickButton('Proceed to payment');
      await wait(0);
      expect(backend.chosen).toEqual(['SSLCOMMERZ', 'SHURJOPAY']);
    });

    it('can be chosen again without a reload', async () => {
      const backend = openBooking();
      backend.unavailable = ['SSLCOMMERZ'];
      await opened();
      expect(radio(/SSLCommerz/)).toBeDisabled();

      backend.unavailable = [];
      await wait(30_000);

      expect(radio(/SSLCommerz/)).toBeEnabled();
    });

    it('still opens the page that the user already has', async () => {
      const backend = openBooking(waiting);
      backend.unavailable = [backend.booking.paymentProvider];
      await heading('Your payment is not finished');

      clickButton('Continue to payment');
      await wait(0);

      expect(goTo).toHaveBeenCalledWith('/test-payment/abc');
    });
  });

  it('goes back to an open payment page', async () => {
    openBooking(waiting);

    expect(await heading('Your payment is not finished')).toBeInTheDocument();
    clickButton('Continue to payment');
    await wait(0);

    expect(goTo).toHaveBeenCalledWith('/test-payment/abc');
  });

  it.each([
    ['FAILED', 'The payment did not work'],
    ['CANCELLED', 'The payment was cancelled'],
    ['NOT_STARTED', 'The payment page could not be opened'],
  ])('%s: says that the seats are still held', async (payment, title) => {
    openBooking({ ...startedTry, payment }, BACK);

    expect(await heading(title)).toBeInTheDocument();
    expect(screen.getByText(/You were not charged/)).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('6:00');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('offers no new try when the payment page would be closed', async () => {
    openBooking({
      payment: 'FAILED',
      remainingMs: 67_000,
      payRemainingMs: 7_000,
    });
    await opened();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();

    await wait(2_500);

    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByText(/not enough time left to pay/)).toBeInTheDocument();
  });

  it('waits for the confirmation, and then shows the booking number', async () => {
    const backend = openBooking(waiting, BACK);

    expect(
      await heading("We're confirming your payment..."),
    ).toBeInTheDocument();
    // Nobody should pay twice or give the seats away now.
    expect(
      screen.queryByRole('button', { name: /payment|Release/ }),
    ).toBeNull();
    backend.booking = {
      ...BOOKING,
      status: 'CONFIRMED',
      payment: 'PAID',
      remainingMs: 0,
    };
    await wait(5_000);

    expect(await heading('Your seats are booked')).toBeInTheDocument();
    expect(screen.getByText(/Booking number/)).toHaveTextContent('9');
    expect(screen.getByText(/We have received/)).toHaveTextContent('৳1,710');
    expect(screen.queryByText(/refund/)).toBeNull();
  });

  it('stops to ask when the result is here', async () => {
    openBooking({ status: 'CONFIRMED', payment: 'PAID', remainingMs: 0 }, BACK);
    await heading('Your seats are booked');
    const before = countCalls('/bookings/9');

    await wait(MINUTE);

    expect(countCalls('/bookings/9')).toBe(before);
  });

  it('keeps asking after the end of the time (BR-15)', async () => {
    const backend = openBooking({
      status: 'EXPIRED',
      payment: 'PENDING',
      remainingMs: 0,
    });

    expect(
      await heading("We're confirming your payment..."),
    ).toBeInTheDocument();
    expect(screen.getByText(/you get all your money back/)).toBeInTheDocument();
    backend.booking = {
      ...backend.booking,
      payment: 'REFUNDED',
      refunds: [{ reason: 'LATE_PAYMENT_NO_SEAT', amountPaisa: 171_000 }],
    };
    await wait(5_000);

    expect(
      await heading('Your refund is on its way: ৳1,710'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Choose seats again' }),
    ).toBeInTheDocument();
  });

  it('shows the refund of a second payment next to the booked seats', async () => {
    openBooking({
      status: 'CONFIRMED',
      payment: 'PAID',
      remainingMs: 0,
      refunds: [{ reason: 'SECOND_PAYMENT', amountPaisa: 171_000 }],
    });

    expect(await heading('Your seats are booked')).toBeInTheDocument();
    expect(screen.getByText(/you have paid twice/)).toBeInTheDocument();
  });
});

describe('choosing the payment company (R10.1)', () => {
  const choice = (name) => screen.getByRole('radio', { name });
  const radios = () => screen.findAllByRole('radio');

  it('suggests the first one, and sends the choice of the user', async () => {
    const backend = openBooking();
    expect(await radios()).toHaveLength(2);
    expect(choice(/SSLCommerz/)).toBeChecked();
    expect(screen.getByText(/Never type the number of a real/)).toBeVisible();

    fireEvent.click(choice(/shurjoPay/));
    await clickButton('Proceed to payment');
    await wait(0);

    expect(backend.chosen).toEqual(['SHURJOPAY']);
  });

  it('uses a new key for another company, also after a lost answer', async () => {
    const backend = openBooking();
    backend.pay = () => {
      throw new TypeError('Failed to fetch');
    };
    await radios();
    await clickButton('Proceed to payment');
    await wait(0);

    fireEvent.click(choice(/shurjoPay/));
    await clickButton('Proceed to payment');
    await wait(0);

    expect(backend.chosen).toEqual(['SSLCOMMERZ', 'SHURJOPAY']);
    expect(new Set(backend.keys).size).toBe(2);
  });

  it('remembers the company of the open payment', async () => {
    openBooking({
      status: 'PENDING_PAYMENT',
      payment: 'PENDING',
      paymentProvider: 'SHURJOPAY',
    });
    await radios();
    expect(choice(/shurjoPay/)).toBeChecked();
    expect(
      screen.getByRole('button', { name: 'Continue to payment' }),
    ).toBeVisible();

    fireEvent.click(choice(/SSLCommerz/));

    expect(payButton()).toBeVisible();
  });

  it('suggests another one when the last company is gone', async () => {
    openBooking({ payment: 'FAILED', paymentProvider: 'TEST' });
    await radios();

    expect(choice(/SSLCommerz/)).toBeChecked();
  });

  it('offers to load the companies again', async () => {
    const backend = openBooking();
    backend.list = () => error(500, 'Something went wrong.');
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(payButton()).toBeNull();

    backend.list = null;
    fireEvent.click(again);

    expect(await radios()).toHaveLength(2);
    expect(payButton()).toBeVisible();
  });

  it('explains a payment that we did not accept (R10.6)', async () => {
    openBooking({
      payment: 'REFUNDED',
      paymentProvider: 'SSLCOMMERZ',
      refunds: [{ reason: 'RISKY_PAYMENT', amountPaisa: 171_000 }],
    });

    expect(
      await heading('We could not accept this payment'),
    ).toBeInTheDocument();
    expect(screen.getByText(/full ৳1,710 back/)).toBeVisible();
    await radios();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });
});

describe('a booking that cannot be shown', () => {
  it.each([
    ['/bookings/abc', 'This link is not complete'],
    ['/bookings/9', 'This link does not work'],
  ])('%s shows "%s" and the way on', async (url, title) => {
    open(url, {
      ...asUser(RAHIM),
      'GET /bookings/9': () => error(404, 'There is no such booking.'),
    });

    expect(await heading(title)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Search for a train' }),
    ).toHaveAttribute('href', '/');
  });

  it('says it when there is no internet at 0:00, and goes on when it is back', async () => {
    const backend = openBooking({ remainingMs: 3_000 });
    await heading('Subarna Express (701)');
    const online = global.fetch;
    global.fetch = jest.fn(() => Promise.reject(new TypeError('no network')));

    await wait(3_500);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The server does not answer.',
    );

    backend.booking = { ...backend.booking, status: 'EXPIRED', remainingMs: 0 };
    global.fetch = online;
    clickButton('Try again');
    expect(await heading('The time is over')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('MyBookingsPage', () => {
  /** Opens the list. Change "bookings" of the result to change the server. */
  const openList = (bookings) => {
    const backend = { bookings };
    open('/bookings', {
      ...asUser(RAHIM),
      'GET /bookings': () => [
        200,
        { bookings: backend.bookings, ticketsLeftToday: 2 },
      ],
    });
    return backend;
  };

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

  it('changes by itself when the first hold ends', async () => {
    const later = { ...BOOKING, id: 10, remainingMs: 8 * MINUTE };
    const backend = openList([{ ...BOOKING, remainingMs: 3_000 }, later]);
    await screen.findAllByText('Held for you');
    backend.bookings = [
      { ...BOOKING, status: 'EXPIRED', remainingMs: 0 },
      later,
    ];

    await wait(2_900);
    expect(screen.getAllByText('Held for you')).toHaveLength(2);
    await wait(200);

    expect(screen.getAllByText('Held for you')).toHaveLength(1);
    expect(screen.getByText('The time is over')).toBeInTheDocument();
  });

  it.each([
    ['the user comes back to the window', () => fireEvent.focus(window)],
    [
      'the tab is visible again',
      () => fireEvent(document, new Event('visibilitychange')),
    ],
    ['the internet is back', () => fireEvent(window, new Event('online'))],
  ])('loads again when %s', async (_, happen) => {
    const backend = openList([BOOKING]);
    await screen.findByText('Held for you');
    backend.bookings = [{ ...BOOKING, status: 'CANCELLED', remainingMs: 0 }];

    happen();

    expect(await screen.findByText('Released')).toBeInTheDocument();
  });

  it('shows a refund', async () => {
    openList([
      {
        ...BOOKING,
        status: 'CANCELLED',
        remainingMs: 0,
        refunds: [{ reason: 'RELEASED', amountPaisa: 171_000 }],
      },
    ]);

    expect(
      await screen.findByText('Released. Your refund is on its way: ৳1,710'),
    ).toBeInTheDocument();
  });

  it('says when there are none', async () => {
    openList([]);

    expect(
      await screen.findByText('You have no bookings yet.'),
    ).toBeInTheDocument();
  });
});
