import { act, screen } from '@testing-library/react';

import { forgetSockets, openSocket } from '../../../tests/fakeSocket';
import {
  RAHIM,
  asUser,
  clickButton,
  error,
  fill,
  heading,
  open,
} from '../../../tests/openApp';
import { DAY_TRAIN, createSeatMap } from '../../../tests/travelData';

const realFetch = global.fetch;
const STAFF = { ...RAHIM, id: 5, role: 'COUNTER_STAFF' };
const URL_OF_PAGE = '/trips/1/standing?from=CGP&to=DAC';
const OFFER = { phase: 'OPEN', farePaisa: 14_000, freePlaces: 30 };

/** A standing ticket, as the server sends it. */
const BOOKING = {
  id: 9,
  status: 'HELD',
  expiresAt: '2026-12-16T12:08:00.000Z',
  remainingMs: 480_000,
  payRemainingMs: 480_000,
  payment: null,
  paymentProvider: null,
  refunds: [],
  trip: { id: 1, train: DAY_TRAIN.train, cancelReason: null },
  class: 'SHOVAN',
  isExtra: false,
  isStanding: true,
  isRefundable: true,
  from: 'CGP',
  to: 'DAC',
  departureAt: DAY_TRAIN.departureAt,
  arrivalAt: DAY_TRAIN.arrivalAt,
  seats: [
    {
      label: 'Standing, coach KA',
      farePaisa: 14_000,
      serviceChargePaisa: 2_000,
    },
  ],
  totalPaisa: 14_000,
  pnr: null,
  passenger: { name: 'Rahim Uddin', nid: '******7890', phone: '*******5678' },
  feedback: { phase: 'NONE', stars: null },
  cancellation: null,
};

// The dates of this file stay the same, so "today" must stay the same too. Without
// this, the tests fail when 20 December 2026 is over.
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-14T06:00:00Z'));
});

afterEach(() => {
  jest.restoreAllMocks();
  forgetSockets();
  global.fetch = realFetch;
});

/** Opens the page with a small backend. "answer" is for the hold or the sale. */
function openStanding({
  user = RAHIM,
  standing = OFFER,
  area = '',
  change,
  answer = () => [201, { booking: BOOKING }],
} = {}) {
  const backend = { standing, requests: [], seatHolds: 0 };
  const buy = ({ body }) => {
    backend.requests.push(body);
    return answer(backend);
  };
  open(`${area}${URL_OF_PAGE}`, {
    ...asUser(user),
    [`GET ${area}/trips/1/seat-map`]: ({ query }) => [
      200,
      {
        seatMap: {
          ...createSeatMap(query.class),
          waitMs: 0,
          standing: backend.standing,
          ...change,
        },
      },
    ],
    'POST /bookings/standing': buy,
    'POST /counter/sales/standing': buy,
    'GET /bookings/9': () => [200, { booking: BOOKING }],
    'GET /payments/providers': () => [
      200,
      { providers: ['TEST'], unavailable: [] },
    ],
    'GET /counter/sales/9': () => [
      200,
      {
        booking: {
          ...BOOKING,
          status: 'CONFIRMED',
          pnr: 'K7M2XW9QTB',
          totalPaisa: 12_000,
        },
      },
    ],
  });

  return backend;
}

describe('StandingPage (R8.4, R12)', () => {
  it('says that there is no seat, holds the place, and shows the price', async () => {
    const backend = openStanding();

    expect(await heading('Subarna Express (701)')).toBeInTheDocument();
    expect(screen.getByText('You have no seat with this ticket')).toBeVisible();
    expect(screen.getByText(/30 standing places free/)).toBeVisible();
    clickButton('Continue');

    expect(
      await screen.findByText('Your standing place is held for you'),
    ).toBeVisible();
    expect(backend.requests).toEqual([
      { tripId: 1, from: 'CGP', to: 'DAC', class: 'SHOVAN' },
    ]);
    expect(screen.getByText('Fare for 1 standing ticket')).toBeVisible();
    expect(screen.getByText('৳120')).toBeVisible();
    expect(screen.getByText('Standing, coach KA')).toBeVisible();
    // The coach is only its name.
    expect(screen.getByText('KA')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Release the place' }),
    ).toBeEnabled();
  });

  it.each([
    ['NOT_OPEN', 0, /from 00:00 on the day before the journey/],
    ['OPEN', 0, /All standing places on this way are taken/],
    ['CLOSED', 0, /Online sales for this train have ended/],
    ['CANCELLED', 0, /The railway has cancelled this train/],
  ])('%s with %i places: says why, without a button', async (...row) => {
    const [phase, freePlaces, text] = row;
    openStanding({ standing: { ...OFFER, phase, freePlaces } });

    expect(await screen.findByText(text)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Continue' }),
    ).not.toBeInTheDocument();
  });

  it('a "no" of the server is shown, and the user can try again', async () => {
    openStanding({
      answer: () => error(409, 'You already have a standing ticket.'),
    });
    await heading('Subarna Express (701)');
    clickButton('Continue');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You already have a standing ticket.',
    );
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('cannot buy with 4 tickets today', async () => {
    openStanding({ change: { ticketsLeftToday: 0 } });

    expect(await screen.findByText(/You have 4 tickets today/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  it('shows at once when another person takes the last place', async () => {
    const backend = openStanding({ standing: { ...OFFER, freePlaces: 1 } });
    expect(await screen.findByText(/1 standing place free/)).toBeVisible();

    backend.standing = { ...OFFER, freePlaces: 0 };
    act(() => openSocket().receive('seats.changed'));

    expect(await screen.findByText(/All standing places/)).toBeVisible();
  });

  it('a train without SHOVAN coaches has no such page', async () => {
    openStanding({ standing: null });

    expect(await heading('This link does not work')).toBeInTheDocument();
  });

  it('the counter sells it for cash, and prints the ticket', async () => {
    const backend = openStanding({
      user: STAFF,
      area: '/counter',
      standing: { ...OFFER, farePaisa: 12_000 },
    });
    expect(
      await screen.findByText('Please tell the customer: there is no seat'),
    ).toBeVisible();
    fill({
      'Full name': 'Salma Khatun',
      'Mobile number': '01912345678',
      'NID number': '5555555555555',
    });
    clickButton('৳120 received: sell 1 standing ticket');

    expect(await screen.findByText('K7M2XW9QTB')).toBeVisible();
    expect(screen.getByText('Standing, coach KA')).toBeVisible();
    expect(backend.requests).toEqual([
      {
        tripId: 1,
        from: 'CGP',
        to: 'DAC',
        class: 'SHOVAN',
        name: 'Salma Khatun',
        phone: '01912345678',
        nid: '5555555555555',
      },
    ]);
  });
});

describe('the way to the page', () => {
  const day = '2026-12-20';

  it.each([
    ['OPEN', 30, '৳14030 places free'],
    ['OPEN', 1, '৳1401 place free'],
    ['OPEN', 0, '৳140No places'],
    ['NOT_OPEN', 0, null],
  ])('search, %s with %i places: %s', async (phase, freePlaces, text) => {
    const trip = { ...DAY_TRAIN, standing: { ...OFFER, phase, freePlaces } };
    open(`/search?from=CGP&to=DAC&date=${day}&class=SHOVAN`, {
      ...asUser(RAHIM),
      'GET /trips': () => [200, { trips: [trip] }],
    });
    await heading('Subarna Express (701)');

    const links = screen
      .queryAllByRole('link', { name: /^Standing ticket/ })
      .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual(
      text ? [[`Standing ticket, no seat${text}`, URL_OF_PAGE]] : [],
    );
  });
});
