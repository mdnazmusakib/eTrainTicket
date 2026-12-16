import { screen, waitFor } from '@testing-library/react';

import { PAID, createList, createRefund } from '../../../tests/bookingData';
import {
  RAHIM,
  asUser,
  clickButton,
  error,
  heading,
  open,
} from '../../../tests/openApp';
import { goTo } from '../../lib/goTo';

jest.mock('../../lib/goTo', () => ({ goTo: jest.fn() }));

const realFetch = global.fetch;

/** The answer of the server: one seat is free now. */
const OFFER = {
  bookingId: 9,
  state: 'OPEN',
  train: PAID.trip.train,
  class: 'SHOVAN',
  from: 'CGP',
  to: 'DAC',
  departureAt: PAID.departureAt,
  arrivalAt: PAID.arrivalAt,
  place: 'Standing, coach KA',
  seat: 'KA-12',
  seatFrom: 'CGP',
  pricePaisa: 5_000,
  remainingMs: 0,
  payRemainingMs: 0,
  waitMs: 0,
  payment: null,
  paymentProvider: null,
  refunds: [],
};
const HELD = {
  ...OFFER,
  state: 'HELD',
  remainingMs: 300_000,
  payRemainingMs: 240_000,
};

function openPage(change, routes, query = '') {
  const server = { upgrade: { ...OFFER, ...change } };
  open(`/bookings/9/upgrade${query}`, {
    ...asUser(RAHIM),
    'GET /bookings/9/upgrade': () => [200, { upgrade: server.upgrade }],
    'GET /payments/providers': () => [
      200,
      { providers: ['TEST'], unavailable: [] },
    ],
    ...routes,
  });
  return server;
}

afterEach(() => {
  global.fetch = realFetch;
  jest.clearAllMocks();
});

describe('from standing to a seat (R8.5, R8.6)', () => {
  it('takes the seat, and then goes to the payment', async () => {
    const paid = jest.fn();
    const server = openPage(
      {},
      {
        'POST /bookings/9/upgrade': () => {
          server.upgrade = HELD;
          return [201, { upgrade: HELD }];
        },
        'POST /bookings/9/upgrade/payments': ({ body, idempotencyKey }) => {
          paid(body, idempotencyKey);
          return [201, { paymentUrl: '/test-payment/abc' }];
        },
      },
    );

    expect(await heading('A seat is free: KA-12')).toBeInTheDocument();
    clickButton('Take this seat for ৳50');
    expect(await heading('Seat KA-12 is held for you')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('5:00');
    expect(
      await screen.findByRole('radio', { name: /Test page/ }),
    ).toBeChecked();
    clickButton('Proceed to payment');

    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/test-payment/abc'));
    expect(paid).toHaveBeenCalledWith(
      { provider: 'TEST' },
      expect.stringMatching(/^[\w-]{36}$/),
    );
  });

  it('says so when somebody else was faster', async () => {
    const server = openPage(
      {},
      {
        'POST /bookings/9/upgrade': () => {
          server.upgrade = { ...OFFER, state: 'NO_SEAT', seat: null };
          return error(409, 'No seat is free right now.');
        },
      },
    );

    await heading('A seat is free: KA-12');
    clickButton('Take this seat for ৳50');

    expect(await heading('No seat is free right now')).toBeInTheDocument();
  });

  it('gives the seat back', async () => {
    const server = openPage(HELD, {
      'POST /bookings/9/upgrade/release': () => {
        server.upgrade = { ...OFFER, state: 'WAIT', waitMs: 270_000 };
        return [200, { upgrade: server.upgrade }];
      },
    });

    await heading('Seat KA-12 is held for you');
    clickButton('Give the seat back');

    expect(await screen.findByText(/try again in 5 min/)).toBeInTheDocument();
  });

  it.each([
    [{ state: 'NOT_STARTED' }, 'You are not on the train yet'],
    [{ state: 'LAST_PART' }, 'You get off at the next stop'],
    [{ state: 'OVER' }, 'This journey is over'],
    [
      { state: 'CHECKING', payment: 'PENDING' },
      "We're confirming your payment...",
    ],
    [{ state: 'DONE', place: 'KA-12' }, 'You have a seat now: KA-12'],
  ])('shows what is possible now: %j', async (change, title) => {
    openPage(change);

    expect(await heading(title)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Take this seat/ }),
    ).not.toBeInTheDocument();
  });

  it('after the payment page, it waits for the answer and has no second button', async () => {
    openPage({ ...HELD, payment: 'PENDING' }, {}, '?payment=return');

    expect(
      await heading("We're confirming your payment..."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /payment/ }),
    ).not.toBeInTheDocument();
  });

  it('late money: shows the refund of 50 taka', async () => {
    openPage({
      state: 'NO_SEAT',
      seat: null,
      refunds: [
        createRefund({ reason: 'LATE_PAYMENT_NO_SEAT', amountPaisa: 5_000 }),
      ],
    });

    expect(await heading('Your refund is on its way: ৳50')).toBeInTheDocument();
  });
});

describe('the way to the page', () => {
  it('My bookings has a link only while a change is possible', async () => {
    open('/bookings', {
      ...asUser(RAHIM),
      'GET /bookings': () => [
        200,
        createList({
          upcoming: [
            { ...PAID, isStanding: true, canUpgrade: true },
            { ...PAID, id: 10 },
          ],
        }),
      ],
    });

    await heading('My bookings');
    expect(
      await screen.findAllByRole('link', { name: 'Look for a free seat' }),
    ).toHaveLength(1);
  });

  it('the price of the booking has the 50 taka in its own line', async () => {
    open('/bookings/9', {
      ...asUser(RAHIM),
      'GET /bookings/9': () => [
        200,
        {
          booking: {
            ...PAID,
            upgradePaisa: 5_000,
            totalPaisa: PAID.totalPaisa + 5_000,
          },
        },
      ],
    });

    expect(await screen.findByText('Change to a seat')).toBeInTheDocument();
    expect(screen.getByText('৳50')).toBeInTheDocument();
    expect(screen.getByText('৳1,760')).toBeInTheDocument();
  });
});
