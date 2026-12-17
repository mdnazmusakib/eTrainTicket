import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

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
  places: ['Standing, coach KA'],
  from: 'CGP',
  to: 'DAC',
  isValid: true,
  isOnTrain: true,
  canGetSeat: true,
  isPaying: false,
};
const SEATS = [
  { coachId: 11, seatNumber: 12, label: 'KA-12' },
  { coachId: 12, seatNumber: 3, label: 'KHA-3' },
];
const POSITION = {
  phase: 'RUNNING',
  current: 'CGP',
  next: 'DAC',
  isAtStop: false,
  changesAt: DAY_TRAIN.arrivalAt,
  seatsFrom: 'DAC',
};
/** One train, as the server sends it: it has left its first station. */
const TRIP = {
  id: 1,
  train: DAY_TRAIN.train,
  departureAt: DAY_TRAIN.departureAt,
  from: 'CGP',
  to: 'DAC',
  position: POSITION,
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
    'GET /tte/trips/1/standing/9/seats': () => [200, { seats: SEATS }],
    ...routes,
  });
  await heading(NAME);
  return server;
}

afterEach(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
});

describe('the trains of the TTE (R1.10)', () => {
  it('shows the trains, finds one by its number, and opens it', async () => {
    const other = {
      ...TRIP,
      id: 2,
      train: { ...TRIP.train, number: 999, nameEn: 'Night Star' },
    };
    open('/tte', {
      ...asUser(TTE),
      'GET /tte/trips': () => [200, { trips: [TRIP, other] }],
      'GET /tte/trips/2': () => [200, { trip: other }],
    });

    expect(await screen.findByText(NAME)).toBeInTheDocument();
    fill({ 'Find a train': '999' });
    expect(screen.queryByText(NAME)).not.toBeInTheDocument();
    clickLink(/Night Star/);

    expect(await heading('Night Star (999)')).toBeInTheDocument();
  });

  it.each([
    [
      {},
      /^Current stop: Chattogram. Next stop: Dhaka$/,
      /^Arrives at Dhaka on /,
    ],
    [
      { isAtStop: true },
      /^Current stop: Chattogram. Next stop: Dhaka$/,
      /^Leaves Chattogram on /,
    ],
    [{ phase: 'BEFORE' }, /has not left yet/, /^Leaves on /],
    [{ phase: 'OVER', next: null }, /journey is over/, /^Arrived on /],
  ])('says where the train is: %j', async (change, stops, time) => {
    await openTrain({ position: { ...POSITION, ...change } });

    expect(screen.getByText(stops)).toBeInTheDocument();
    expect(screen.getByText(time)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /arrived|left/i }),
    ).not.toBeInTheDocument();
  });

  it('moves the train without a click: the page asks again', async () => {
    jest.useFakeTimers();
    const server = await openTrain();
    server.trip = {
      ...TRIP,
      position: { ...POSITION, phase: 'OVER', current: 'DAC', next: null },
    };

    await act(() => jest.advanceTimersByTimeAsync(20_000));

    expect(screen.getByText('The journey is over.')).toBeInTheDocument();
  });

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

describe('passengers without a seat (R1.12)', () => {
  it('gives the chosen seat, only after the TTE says that the cash is there', async () => {
    const sold = jest.fn();
    const server = await openTrain(
      {},
      {
        'POST /tte/trips/1/upgrades': ({ body }) => {
          sold(body);
          server.trip = { ...TRIP, standing: [] };
          return [201, { upgrade: { seat: 'KHA-3', pricePaisa: 5_000 } }];
        },
      },
    );

    clickButton('Find a free seat');
    // The first one is in the coach of the passenger.
    expect(await screen.findByLabelText('Free seat')).toHaveValue('KA-12');
    fill({ 'Free seat': 'KHA-3' });
    clickButton('Give seat KHA-3 for ৳50');
    expect(
      screen.getByText('Have you taken ৳50 in cash from Salma Khatun?'),
    ).toBeInTheDocument();
    expect(sold).not.toHaveBeenCalled();
    clickButton('Yes, I have ৳50');

    expect(
      await screen.findByText('Salma Khatun has seat KHA-3 now. You took ৳50.'),
    ).toBeInTheDocument();
    expect(sold.mock.calls).toEqual([
      [{ bookingId: 9, coachId: 12, seatNumber: 3 }],
    ]);
    expect(
      await screen.findByText(/Nobody is standing on the train/),
    ).toBeInTheDocument();
  });

  it('shows why it did not work', async () => {
    await openTrain(
      {},
      {
        'POST /tte/trips/1/upgrades': () =>
          error(409, 'This seat is not free any more.'),
      },
    );

    clickButton('Find a free seat');
    await screen.findByLabelText('Free seat');
    clickButton('Give seat KA-12 for ৳50');
    clickButton('Yes, I have ৳50');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This seat is not free any more.',
    );
  });

  it('says when no seat is free', async () => {
    await openTrain(
      {},
      { 'GET /tte/trips/1/standing/9/seats': () => [200, { seats: [] }] },
    );

    clickButton('Find a free seat');

    expect(
      await screen.findByText('No seat is free up to Dhaka right now.'),
    ).toBeInTheDocument();
  });

  it('has no button while the passenger pays online, or gets off soon', async () => {
    await openTrain({
      standing: [
        { ...STANDING, isPaying: true },
        { ...STANDING, bookingId: 10, canGetSeat: false },
      ],
    });

    expect(screen.getByText(/Please do not take money/)).toBeInTheDocument();
    expect(screen.getByText(/Gets off at the next stop/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Find a free seat' }),
    ).not.toBeInTheDocument();
  });
});

describe('tickets and seats (R1.10, R1.11)', () => {
  const SEATED = { ...STANDING, canGetSeat: false, places: ['KA-3'] };
  const FIND = 'POST /tte/trips/1/tickets/find';

  it.each([
    [{}, 'Valid on the train now'],
    [{ isOnTrain: false }, /not for this part of the route/],
    [{ isValid: false }, /Not valid/],
  ])('finds a ticket by its PNR: %j', async (state, text) => {
    await openTrain(
      { standing: [] },
      {
        [FIND]: ({ body }) =>
          body.pnr === PNR
            ? [200, { tickets: [{ ...SEATED, ...state }] }]
            : error(400, 'wrong'),
      },
    );

    fill({ 'PNR or NID number': ' k7m2xw9qtb ' });
    clickButton('Find ticket');

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByText('KA-3. Chattogram to Dhaka')).toBeInTheDocument();
  });

  it('finds a standing passenger by the NID, and gives a seat there', async () => {
    const searched = jest.fn();
    await openTrain(
      { standing: [] },
      {
        [FIND]: ({ body }) => {
          searched(body);
          return [200, { tickets: [STANDING] }];
        },
        'POST /tte/trips/1/upgrades': () => [
          201,
          { upgrade: { seat: 'KA-12', pricePaisa: 5_000 } },
        ],
      },
    );

    fill({ 'PNR or NID number': '5555555555555' });
    clickButton('Find ticket');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Find a free seat' }),
    );
    await screen.findByLabelText('Free seat');
    clickButton('Give seat KA-12 for ৳50');
    clickButton('Yes, I have ৳50');

    expect(await screen.findByText(/has seat KA-12 now/)).toBeInTheDocument();
    expect(searched.mock.calls).toEqual([[{ nid: '5555555555555' }]]);
    // The old answer still says "standing", so it is gone.
    expect(
      screen.queryByText('Valid on the train now'),
    ).not.toBeInTheDocument();
  });

  it('lists a coach seat by seat, with what is free from the next stop on', async () => {
    const seats = [
      {
        label: 'KA-1',
        state: 'TAKEN',
        passenger: SALMA,
        from: 'CGP',
        to: 'DAC',
        free: null,
      },
      { label: 'KA-2', state: 'EMPTY', free: { from: 'CGP', until: null } },
      { label: 'KA-3', state: 'EMPTY', free: { from: 'CGP', until: 'DAC' } },
      { label: 'KA-4', state: 'IN_PROGRESS', free: null },
      { label: 'KA-5', state: 'EMPTY', free: null },
    ].map((seat, index) => ({ ...seat, seatNumber: index + 1 }));
    await openTrain(
      { standing: [] },
      {
        'GET /tte/trips/1/coaches/11': () => [
          200,
          { coach: { id: 11, code: 'KA', class: 'SHOVAN', seats } },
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
      'KA-2Free from Chattogram',
      'KA-3Free from Chattogram to Dhaka',
      'KA-4Somebody is paying for it now',
      'KA-5Empty now, but taken soon',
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
