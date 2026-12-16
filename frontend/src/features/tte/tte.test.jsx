import { screen, waitFor, within } from '@testing-library/react';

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
import { DAY_TRAIN } from '../../../tests/travelData';

const realFetch = global.fetch;
const TTE = { ...RAHIM, id: 6, name: 'Tania Islam', role: 'TTE' };
const PNR = 'K7M2XW9QTB';

const SALMA = {
  name: 'Salma Khatun',
  nid: '*********5555',
  phone: '*******5678',
};
const STANDING = {
  bookingId: 9,
  passenger: SALMA,
  place: 'Standing, coach KA',
  from: 'CGP',
  to: 'DAC',
  isPaying: false,
  freeSeat: 'KA-12',
};
/** One train, as the server sends it: it has left its first station. */
const TRIP = {
  id: 1,
  train: DAY_TRAIN.train,
  departureAt: DAY_TRAIN.departureAt,
  timetable: {
    phase: 'BETWEEN',
    station: 'CGP',
    next: 'DAC',
    time: DAY_TRAIN.arrivalAt,
  },
  from: 'CGP',
  to: 'DAC',
  position: 'CGP',
  isAtEnd: false,
  stops: [],
  next: {
    stopIndex: 1,
    code: 'DAC',
    plannedAt: DAY_TRAIN.arrivalAt,
    isOpen: true,
  },
  coaches: [{ id: 11, code: 'KA', class: 'SHOVAN', isExtra: false }],
  standing: [STANDING],
  upgradePaisa: 5_000,
};
const NAME = `${TRIP.train.nameEn} (${TRIP.train.number})`;

/** Opens the page of a train. "change" is what the server says about it. */
async function openTrain(change, routes) {
  const server = { trip: { ...TRIP, ...change } };
  open('/tte/trips/1', {
    ...asUser(TTE),
    'GET /tte/trips/1': () => [200, { trip: server.trip }],
    ...routes,
  });
  await heading(NAME);
  return server;
}

afterEach(() => {
  global.fetch = realFetch;
});

describe('the trains of the TTE (R1.10)', () => {
  it('shows the trains, finds one by its number, and opens it', async () => {
    const other = {
      ...TRIP,
      id: 2,
      train: { ...TRIP.train, number: 999, nameEn: 'Night Star' },
      position: null,
    };
    open('/tte', {
      ...asUser(TTE),
      'GET /tte/trips': () => [200, { trips: [TRIP, other] }],
      'GET /tte/trips/2': () => [200, { trip: other }],
    });

    expect(
      await screen.findByText(/Last station: Chattogram/),
    ).toBeInTheDocument();
    fill({ 'Find a train': '999' });
    expect(screen.queryByText(NAME)).not.toBeInTheDocument();
    clickLink(/Night Star/);

    expect(await heading('Night Star (999)')).toBeInTheDocument();
  });

  const NOT_MARKED = 'No TTE has marked this train yet.';
  it.each([
    ['BEFORE', 'The train has not left yet.', /: leaves Chattogram on /],
    ['AT', NOT_MARKED, /: at Chattogram, leaves on /],
    ['BETWEEN', NOT_MARKED, /: between Chattogram and Dhaka, arrives on /],
    ['OVER', NOT_MARKED, /: arrived at Chattogram on /],
  ])(
    'nobody has pressed the button, and the timetable says %s',
    async (phase, status, text) => {
      const timetable = { ...TRIP.timetable, phase };
      const trip = { ...TRIP, position: null, timetable };
      open('/tte', {
        ...asUser(TTE),
        'GET /tte/trips': () => [200, { trips: [trip] }],
        'GET /tte/trips/1': () => [200, { trip }],
      });

      expect(await screen.findByText(status)).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      clickLink(new RegExp(TRIP.train.nameEn));
      await heading(NAME);
      expect(screen.getByText(status)).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
    },
  );

  it('a normal user cannot open them', async () => {
    open('/tte/trips/1', asUser(RAHIM));

    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: NAME }),
      ).not.toBeInTheDocument(),
    );
    expect(
      global.fetch.mock.calls.some(([url]) => url.startsWith('/api/tte')),
    ).toBe(false);
  });
});

describe('the button "Arrived" (R8.5)', () => {
  it('asks first, and then sends the station that the page shows', async () => {
    const sent = jest.fn();
    const server = await openTrain(
      {},
      {
        'POST /tte/trips/1/arrival': ({ body }) => {
          sent(body);
          server.trip = { ...TRIP, position: 'DAC', next: null, standing: [] };
          return [200, { trip: server.trip }];
        },
      },
    );

    clickButton('Arrived at Dhaka');
    expect(sent).not.toHaveBeenCalled();
    clickButton('No, go back');
    clickButton('Arrived at Dhaka');
    clickButton('Yes, arrived');

    expect(
      await screen.findByText(/This is the last station/),
    ).toBeInTheDocument();
    expect(sent.mock.calls).toEqual([[{ stopIndex: 1 }]]);
  });

  it('is closed before the time in the timetable', async () => {
    await openTrain({ next: { ...TRIP.next, isOpen: false } });

    expect(
      screen.getByRole('button', { name: 'Arrived at Dhaka' }),
    ).toBeDisabled();
    expect(
      screen.getByText(/from the time in the timetable on/),
    ).toBeInTheDocument();
  });

  it('says "has left" for the first station', async () => {
    await openTrain({
      position: null,
      next: { ...TRIP.next, stopIndex: 0, code: 'CGP' },
      standing: [],
    });

    expect(
      screen.getByRole('button', { name: 'The train has left Chattogram' }),
    ).toBeEnabled();
  });
});

describe('passengers without a seat (R1.12)', () => {
  it('gives a seat only after the TTE says that the cash is there', async () => {
    const sold = jest.fn();
    const server = await openTrain(
      {},
      {
        'POST /tte/trips/1/upgrades': ({ body }) => {
          sold(body);
          server.trip = { ...TRIP, standing: [] };
          return [201, { upgrade: { seat: 'KA-12', pricePaisa: 5_000 } }];
        },
      },
    );

    clickButton('Give seat KA-12 for ৳50');
    expect(
      screen.getByText('Have you taken ৳50 in cash from Salma Khatun?'),
    ).toBeInTheDocument();
    expect(sold).not.toHaveBeenCalled();
    clickButton('Yes, I have ৳50');

    expect(
      await screen.findByText('Salma Khatun has seat KA-12 now. You took ৳50.'),
    ).toBeInTheDocument();
    expect(sold.mock.calls).toEqual([[{ bookingId: 9 }]]);
    expect(
      await screen.findByText(/Nobody is standing on the train/),
    ).toBeInTheDocument();
  });

  it('shows why it did not work', async () => {
    await openTrain(
      {},
      {
        'POST /tte/trips/1/upgrades': () =>
          error(409, 'No seat is free right now.'),
      },
    );

    clickButton('Give seat KA-12 for ৳50');
    clickButton('Yes, I have ৳50');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No seat is free right now.',
    );
  });

  it('has no button while the passenger pays online, or without a free seat', async () => {
    await openTrain({
      standing: [
        { ...STANDING, isPaying: true, freeSeat: null },
        { ...STANDING, bookingId: 10, freeSeat: null },
      ],
    });

    expect(screen.getByText(/Please do not take money/)).toBeInTheDocument();
    expect(
      screen.getByText('No seat is free up to Dhaka right now.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Give seat/ }),
    ).not.toBeInTheDocument();
  });
});

describe('tickets and seats (R1.10)', () => {
  it.each([
    [{ isValid: true, isOnTrain: true }, 'Valid on the train now'],
    [{ isValid: true, isOnTrain: false }, /not for this part of the route/],
    [{ isValid: false, isOnTrain: true }, /Not valid/],
  ])('finds a ticket by its PNR: %j', async (state, text) => {
    await openTrain(
      { standing: [] },
      {
        'POST /tte/trips/1/tickets/find': ({ body }) =>
          body.pnr === PNR
            ? [
                200,
                {
                  ticket: {
                    ...state,
                    pnr: PNR,
                    passenger: SALMA,
                    places: ['KA-3'],
                    from: 'CGP',
                    to: 'DAC',
                  },
                },
              ]
            : error(400, 'wrong'),
      },
    );

    fill({ PNR: ' k7m2xw9qtb ' });
    clickButton('Find ticket');

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByText('KA-3. Chattogram to Dhaka')).toBeInTheDocument();
  });

  it('lists the passengers of a coach, seat by seat', async () => {
    await openTrain(
      { standing: [] },
      {
        'GET /tte/trips/1/coaches/11': () => [
          200,
          {
            coach: {
              id: 11,
              code: 'KA',
              class: 'SHOVAN',
              seats: [
                {
                  seatNumber: 1,
                  label: 'KA-1',
                  state: 'TAKEN',
                  passenger: SALMA,
                  from: 'CGP',
                  to: 'DAC',
                },
                {
                  seatNumber: 2,
                  label: 'KA-2',
                  state: 'FREE',
                  freeUntil: 'DAC',
                },
                { seatNumber: 3, label: 'KA-3', state: 'IN_PROGRESS' },
              ],
            },
          },
        ],
      },
    );

    fill({ Coach: '11' });
    const rows = within(
      await screen.findByRole('list', { name: 'Seats of coach KA' }),
    )
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent);

    expect(rows).toEqual([
      'KA-1Salma KhatunNID *********5555, phone *******5678Chattogram to Dhaka',
      'KA-2Free until Dhaka',
      'KA-3Somebody is paying for it now',
    ]);
  });
});

describe('the cash of the TTE', () => {
  it('shows every change and the sum', async () => {
    open('/tte/cash', {
      ...asUser(TTE),
      'GET /tte/cash': () => [
        200,
        {
          cashPaisa: 10_000,
          upgrades: [1, 2].map((id) => ({
            id,
            train: TRIP.train,
            seat: `KA-${id}`,
            pricePaisa: 5_000,
            paidAt: '2026-12-16T10:00:00.000Z',
          })),
        },
      ],
    });

    expect(await screen.findByText('৳100')).toBeInTheDocument();
    expect(screen.getByText('Seat KA-2')).toBeInTheDocument();
  });

  it('says when there is none', async () => {
    open('/tte/cash', {
      ...asUser(TTE),
      'GET /tte/cash': () => [200, { cashPaisa: 0, upgrades: [] }],
    });

    expect(
      await screen.findByText('You have not taken cash today.'),
    ).toBeInTheDocument();
  });
});
