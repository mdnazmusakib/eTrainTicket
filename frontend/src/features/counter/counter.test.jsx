import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import { forgetSockets } from '../../../tests/fakeSocket';
import {
  RAHIM,
  asUser,
  clickButton,
  clickLink,
  error,
  fill,
  heading,
  open,
} from '../../../tests/openApp';
import { DAY_TRAIN, createSeatMap, seats } from '../../../tests/travelData';
import { addDays, toDhakaDay } from '../../lib/dates';

const realFetch = global.fetch;
const STAFF = { ...RAHIM, id: 5, name: 'Karim Hossain', role: 'COUNTER_STAFF' };
const CUSTOMER = {
  'Full name': 'Salma Khatun',
  'Mobile number': '01912345678',
  'NID number': '5555555555555',
};
const PROOF = { pnr: 'K7M2XW9QTB', nid: '5555555555555' };

/** A sold ticket, as the server sends it. */
const TICKET = {
  id: 9,
  status: 'CONFIRMED',
  pnr: PROOF.pnr,
  trip: { id: 1, train: DAY_TRAIN.train, cancelReason: null },
  class: 'SNIGDHA',
  isExtra: false,
  isRefundable: true,
  from: 'CGP',
  to: 'DAC',
  departureAt: DAY_TRAIN.departureAt,
  arrivalAt: DAY_TRAIN.arrivalAt,
  seats: [{ label: 'NEO-1' }, { label: 'NEO-2' }],
  totalPaisa: 171_000,
  soldAt: '2026-12-16T06:00:00.000Z',
  passenger: {
    name: 'Salma Khatun',
    nid: '*********5555',
    phone: '*******5678',
  },
  cancellation: {
    phase: 'OPEN',
    percent: 25,
    deductionPaisa: 42_750,
    serviceChargePaisa: 0,
    refundPaisa: 128_250,
    validUntil: '2026-12-19T01:00:00.000Z',
  },
  refund: null,
};

const openAsStaff = (url, routes) => open(url, { ...asUser(STAFF), ...routes });

afterEach(() => {
  forgetSockets();
  global.fetch = realFetch;
});

describe('selling at the counter (R1.8, R1.9)', () => {
  const SEATS = '/counter/trips/1/seats?from=CGP&to=DAC&class=SNIGDHA';

  /** Opens the seats with a small backend. "sell" answers the sale. */
  function openSeats(sell, change) {
    const backend = { taken: {}, requests: [], holds: 0 };
    openAsStaff(SEATS, {
      'GET /counter/trips/1/seat-map': ({ query }) => [
        200,
        {
          seatMap: {
            ...createSeatMap(query.class, backend.taken),
            waitMs: 0,
            ...change,
          },
        },
      ],
      'POST /counter/sales': ({ body }) => {
        backend.requests.push(body);
        return sell ? sell(backend) : [201, { booking: TICKET }];
      },
      'GET /counter/sales/9': () => [200, { booking: TICKET }],
      // A hold of the website. The counter must never make one.
      'POST /bookings': () => {
        backend.holds += 1;
        return error(500, 'Not at the counter.');
      },
    });

    return backend;
  }
  const choose = async (label) =>
    fireEvent.click(
      await screen.findByRole('button', { name: `${label}, Available` }),
    );

  it('finds trains with the prices of the counter, and stays at the counter', async () => {
    const day = addDays(toDhakaDay(new Date()), 2);
    const saved = jest.fn(() => [201, {}]);
    openAsStaff('/counter', {
      'GET /counter/trips': () => [
        200,
        { trips: [{ ...DAY_TRAIN, classes: [seats('SHOVAN', 35100, 5)] }] },
      ],
      'POST /recent-searches': saved,
    });
    await heading('Sell tickets');
    fill({ From: 'Chattogram', To: 'Dhaka', Date: day });
    await waitFor(() => expect(screen.getByLabelText('Class')).toBeEnabled());
    fill({ Class: 'SHOVAN' });
    clickButton('Search trains');

    const link = await screen.findByRole('link', { name: /^Shovan ৳351/ });
    expect(link).toHaveAttribute(
      'href',
      '/counter/trips/1/seats?from=CGP&to=DAC&class=SHOVAN',
    );
    expect(saved).not.toHaveBeenCalled();
  });

  it('sells the seats for cash, and shows the ticket to print', async () => {
    const backend = openSeats();
    await choose('NEO-1');
    await choose('NEO-2');
    fill(CUSTOMER);

    clickButton('৳1,710 received: sell 2 seats');

    expect(await screen.findByText(TICKET.pnr)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Print or save as PDF' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/bring this paper and your NID/)).toBeVisible();
    expect(backend.requests).toEqual([
      {
        tripId: 1,
        from: 'CGP',
        to: 'DAC',
        class: 'SNIGDHA',
        seats: [
          { coachId: 12, seatNumber: 1 },
          { coachId: 12, seatNumber: 2 },
        ],
        name: 'Salma Khatun',
        phone: '01912345678',
        nid: '5555555555555',
      },
    ]);
  });

  it('cannot sell without a seat', async () => {
    openSeats();

    expect(
      await screen.findByRole('button', { name: 'Choose seats first' }),
    ).toBeDisabled();
  });

  it('a "no" of the server keeps the typed customer', async () => {
    openSeats(() =>
      error(409, 'This NID already has 4 tickets today. Online and counter.'),
    );
    await choose('NEO-1');
    fill(CUSTOMER);
    clickButton(/received: sell 1 seat/);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'already has 4 tickets today',
    );
    expect(screen.getByLabelText('Full name')).toHaveValue('Salma Khatun');
    expect(
      screen.getByRole('link', { name: 'your sales of today' }),
    ).toHaveAttribute('href', '/counter/sales');
  });

  it('when a seat is gone, the others are not sold by themselves', async () => {
    const backend = openSeats((state) => {
      state.taken = { 1: 'BOOKED' };
      return error(409, 'Seat NEO-1 is not free any more.');
    });
    await choose('NEO-1');
    await choose('NEO-2');
    fill(CUSTOMER);
    clickButton(/received: sell 2 seats/);

    const dialog = within(
      await screen.findByRole('dialog', { name: 'One of your seats is gone' }),
    );
    clickButton('Continue with the remaining 1 seat', dialog);

    expect(
      await screen.findByRole('button', { name: '৳855 received: sell 1 seat' }),
    ).toBeEnabled();
    expect(backend.requests).toHaveLength(1);
    expect(backend.holds).toBe(0);
  });

  it('tells the staff about tickets without a refund', async () => {
    openSeats(null, { isRefundable: false });

    expect(
      await screen.findByText(/Please tell the customer: this ticket is not/),
    ).toBeVisible();
  });

  it('a cancelled ticket cannot be printed', async () => {
    openAsStaff('/counter/sales/9', {
      'GET /counter/sales/9': () => [
        200,
        { booking: { ...TICKET, status: 'CANCELLED' } },
      ],
    });

    expect(await heading('This ticket is cancelled')).toBeInTheDocument();
    expect(screen.queryByText(TICKET.pnr)).not.toBeInTheDocument();
  });
});

describe('refunds at the counter (R22.8)', () => {
  async function find(ticket, routes) {
    const requests = [];
    const answer = ({ body }) => {
      requests.push(body);
      return [200, { booking: ticket }];
    };
    openAsStaff('/counter/refunds', {
      'POST /counter/tickets/find': answer,
      ...routes,
    });
    await heading('Refunds');
    // As people type it.
    fill({ PNR: 'k7m2x-w9qtb', 'NID number': PROOF.nid });
    clickButton('Find ticket');

    return requests;
  }

  const CANCELLED = { ...TICKET, status: 'CANCELLED', cancellation: null };

  it('shows the amount first, and then cancels', async () => {
    const cancelled = [];
    const requests = await find(TICKET, {
      'POST /counter/tickets/cancel': ({ body }) => {
        cancelled.push(body);
        return [
          200,
          {
            booking: {
              ...CANCELLED,
              refund: {
                status: 'PAID',
                amountPaisa: 128_250,
                paidAt: '2026-12-16T07:00:00.000Z',
              },
            },
          },
        ];
      },
    });

    expect(await screen.findByText('Deduction (25%)')).toBeVisible();
    expect(screen.getByText('−৳427.50')).toBeVisible();
    expect(requests).toEqual([PROOF]);
    expect(cancelled).toEqual([]);

    clickButton('Cancel the ticket and pay ৳1,282.50');

    expect(await screen.findByText(/was paid back in cash/)).toHaveTextContent(
      '৳1,282.50',
    );
    expect(cancelled).toEqual([{ ...PROOF, refundPaisa: 128_250 }]);
    expect(
      screen.queryByRole('button', { name: /^Cancel the ticket/ }),
    ).not.toBeInTheDocument();
  });

  it('pays 100% after the railway has cancelled the train', async () => {
    const waiting = {
      ...CANCELLED,
      trip: { ...TICKET.trip, cancelReason: 'Flood on the line' },
      refund: { status: 'PENDING', amountPaisa: 171_000, paidAt: null },
    };
    const pay = jest.fn(() => [
      200,
      {
        booking: {
          ...waiting,
          refund: { ...waiting.refund, status: 'PAID', paidAt: TICKET.soldAt },
        },
      },
    ]);
    await find(waiting, { 'POST /counter/tickets/pay-refund': pay });

    expect(await screen.findByText(/Flood on the line/)).toBeVisible();
    clickButton('Pay ৳1,710');

    expect(await screen.findByText(/was paid back in cash/)).toBeVisible();
    expect(pay.mock.calls[0][0].body).toEqual(PROOF);
  });

  it.each([
    ['TOO_LATE', /It is too late/],
    ['NO_REFUNDS', /are not refundable/],
  ])('%s: says why, without a button', async (phase, text) => {
    await find({ ...TICKET, cancellation: { phase } });

    expect(await screen.findByText(text)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /pay/i }),
    ).not.toBeInTheDocument();
  });

  it('shows the answer for a wrong number', async () => {
    await find(null, {
      'POST /counter/tickets/find': () =>
        error(404, 'There is no ticket with this PNR and this NID.'),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('no ticket');
  });
});

describe("today's sales", () => {
  it('shows the cash, the tickets to print, and the refunds', async () => {
    openAsStaff('/counter/sales', {
      'GET /counter/sales': () => [
        200,
        {
          sales: [
            TICKET,
            { ...TICKET, id: 8, pnr: 'ABCDEFGH23', status: 'CANCELLED' },
          ],
          refunds: [
            {
              id: 3,
              pnr: 'ABCDEFGH23',
              amountPaisa: 400_000,
              paidAt: TICKET.soldAt,
            },
          ],
          soldPaisa: 342_000,
          refundedPaisa: 400_000,
          cashPaisa: -58_000,
        },
      ],
      'GET /counter/sales/9': () => [200, { booking: TICKET }],
    });
    await heading("Today's sales");

    expect(screen.getByText('Cash of today').nextSibling).toHaveTextContent(
      '−৳580',
    );
    expect(
      screen.queryByRole('link', { name: 'Print ABCDEFGH23' }),
    ).not.toBeInTheDocument();
    clickLink(`Print ${TICKET.pnr}`);
    expect(
      await screen.findByRole('link', { name: 'Sell the next ticket' }),
    ).toBeInTheDocument();
  });
});
