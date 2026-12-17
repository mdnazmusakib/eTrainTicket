import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

import { forgetSockets, openSocket } from '../../../tests/fakeSocket';
import {
  RAHIM,
  asGuest,
  asUser,
  clickButton,
  error,
  heading,
  open,
} from '../../../tests/openApp';
import { createSeatMap, seats } from '../../../tests/travelData';

const realFetch = global.fetch;
const URL_OF_PAGE = '/trips/1/seats?from=CGP&to=DAC&class=SNIGDHA';

afterEach(() => {
  forgetSockets();
  global.fetch = realFetch;
});

/** Opens the page with a small backend that remembers the taken seats. */
function openSeats({ url = URL_OF_PAGE, user = RAHIM, change, hold } = {}) {
  const backend = { taken: {}, change, requests: [] };
  open(url, {
    ...asUser(user),
    'GET /trips/1/seat-map': ({ query }) => [
      200,
      {
        seatMap: {
          ...createSeatMap(query.class, backend.taken),
          ...backend.change,
        },
      },
    ],
    'POST /bookings': ({ body }) => {
      backend.requests.push(body);
      return hold ? hold(backend) : [201, { booking: { id: 9 } }];
    },
    // The next page is not part of this test.
    'GET /bookings/9': () => new Promise(() => {}),
  });

  return backend;
}

const seat = (name) => screen.findByRole('button', { name });
const choose = async (label) =>
  fireEvent.click(await seat(`${label}, Available`));
const somebodyTakes = async (backend, taken) => {
  backend.taken = taken;
  act(() => openSocket().receive('seats.changed'));
};
const conflict = (code, message) => [409, { error: { code, message } }];

describe('SeatPage', () => {
  it('sends a guest to the login (Sakib, 2026-12-15)', async () => {
    open(URL_OF_PAGE, asGuest);

    expect(await heading('Log in')).toBeInTheDocument();
    expect(openSocket()).toBeUndefined();
  });

  it('shows train, times, classes, and the first coach with a free seat', async () => {
    openSeats();

    expect(await heading('Subarna Express (701)')).toBeInTheDocument();
    expect(screen.getByText('07:00')).toBeInTheDocument();
    expect(screen.getByText('12:30')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Snigdha.*855.*5 free/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    // All seats of JA are taken.
    expect(await screen.findByText('NEO selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'JA 0 free' })).toBeEnabled();
  });

  describe('XTRA coaches (R25, BR-40)', () => {
    const classes = [
      seats('SHOVAN', 28500, 5),
      seats('SHOVAN', 33800, 5, true),
    ];
    const XTRA_COACH = {
      id: 31,
      code: 'XTRA-KA',
      seatCount: 5,
      freeSeats: 5,
      takenSeats: {},
    };

    it('shows their price and their coach, and says "not refundable" before the hold', async () => {
      const backend = openSeats({
        url: '/trips/1/seats?from=CGP&to=DAC&class=SHOVAN&xtra=true',
        change: { classes, coaches: [XTRA_COACH], isRefundable: false },
      });

      await choose('XTRA-KA-1');

      expect(
        screen.getByRole('button', { name: /^Shovan XTRA/ }),
      ).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /^Shovan ৳/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(screen.getByText(/This ticket is not refundable/)).toBeVisible();
      // The price of the bar at the bottom, and not only of the button.
      expect(
        screen.getByText('1 seat selected').parentElement,
      ).toHaveTextContent('৳338');
      expect(screen.getByText('Coach').nextSibling).toHaveTextContent(
        /^XTRA-KA$/,
      );
      clickButton('Continue');
      await waitFor(() =>
        expect(backend.requests).toMatchObject([
          { class: 'SHOVAN', seats: [{ coachId: 31, seatNumber: 1 }] },
        ]),
      );
    });

    it('a change from normal to XTRA starts again, and says why', async () => {
      const queries = [];
      open('/trips/1/seats?from=CGP&to=DAC&class=SHOVAN', {
        ...asUser(RAHIM),
        'GET /trips/1/seat-map': ({ query }) => {
          queries.push(query.xtra);
          return [200, { seatMap: { ...createSeatMap('SHOVAN'), classes } }];
        },
      });
      await choose('KA-1');
      expect(screen.queryByText(/not refundable/)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Shovan XTRA/ }));

      expect(
        await screen.findByText(
          'One booking cannot have normal and XTRA seats, so KA-1 is not selected any more.',
        ),
      ).toBeInTheDocument();
      await waitFor(() => expect(queries).toEqual([undefined, 'true']));
    });
  });

  it('shows the four states with words, not only with colours (R26, BR-44)', async () => {
    const backend = openSeats();
    backend.taken = { 2: 'IN_PROGRESS', 3: 'BOOKED', 4: 'MINE' };

    await choose('NEO-1');

    expect(await seat('NEO-1, Selected')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await seat('NEO-2, In progress')).toBeDisabled();
    expect(await seat('NEO-3, Booked')).toBeDisabled();
    expect(await seat('NEO-4, held by you')).toBeDisabled();
    expect(await seat('NEO-5, Available')).toBeEnabled();
  });

  it('holds seats of two coaches of one class in one booking (BR-25)', async () => {
    const backend = openSeats();

    await choose('NEO-1');
    clickButton('TA 2 free');
    await choose('TA-2');
    expect(screen.getByText('2 seats selected')).toBeInTheDocument();
    expect(screen.getByText('৳1,710')).toBeInTheDocument();
    clickButton('Continue');

    await waitFor(() => expect(backend.requests).toHaveLength(1));
    expect(backend.requests[0]).toEqual({
      tripId: 1,
      from: 'CGP',
      to: 'DAC',
      class: 'SNIGDHA',
      seats: [
        { coachId: 12, seatNumber: 1 },
        { coachId: 13, seatNumber: 2 },
      ],
    });
  });

  it('shows the waiting time after an unpaid hold, and then goes on (BR-32)', async () => {
    const backend = openSeats({ change: { waitMs: 1_200 } });
    await choose('NEO-1');

    expect(screen.getByRole('timer')).toHaveTextContent('0:02');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    backend.change = { waitMs: 0 };

    await waitFor(
      () =>
        expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled(),
      { timeout: 3_000 },
    );
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('clears the seats with a message when the class changes (Sakib, 2026-12-15)', async () => {
    openSeats();
    await choose('NEO-1');

    clickButton(/Shovan/);

    expect(
      await screen.findByText(/only one class, so NEO-1 is not selected/),
    ).toBeInTheDocument();
    expect(await screen.findByText('KA selected')).toBeInTheDocument();
    expect(screen.getByText('0 seats selected')).toBeInTheDocument();
  });

  it('stops at the number of tickets that are left today (BR-08)', async () => {
    openSeats({ change: { ticketsLeftToday: 2 } });
    await choose('NEO-1');
    await choose('NEO-2');

    await choose('NEO-3');

    expect(
      screen.getByText(/You can select at most 2 seats now/),
    ).toBeInTheDocument();
    expect(screen.getByText('2 seats selected')).toBeInTheDocument();
    // Another click on a chosen seat gives it back.
    fireEvent.click(await seat('NEO-2, Selected'));
    expect(screen.getByText('1 seat selected')).toBeInTheDocument();
  });

  it.each([
    ['NOT_OPEN', /not on sale yet/],
    ['CLOSED', /Online sales for this train have ended/],
  ])('only shows the seats when the sale is %s', async (phase, text) => {
    const classes = [{ code: 'SNIGDHA', farePaisa: 85_500, freeSeats: 0 }];
    openSeats({ change: { phase, classes } });

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(await seat('NEO-1, Available')).toBeDisabled();
  });

  it('sends a user without a checked email to the verification (BR-02)', async () => {
    openSeats({ user: { ...RAHIM, isVerified: false } });

    expect(
      await screen.findByRole('link', { name: 'Verify your email to book' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it.each([
    ['no station', '/trips/1/seats?from=CGP'],
    ['no class', '/trips/1/seats?from=CGP&to=DAC'],
    ['an unknown class', '/trips/1/seats?from=CGP&to=DAC&class=GOLD'],
  ])('explains a link with %s', async (_, url) => {
    openSeats({ url });

    expect(await heading('This link is not complete')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Search for a train' }),
    ).toHaveAttribute('href', '/');
  });

  it.each([
    [400, 'Some fields are not correct.'],
    [404, 'There is no such trip.'],
  ])('shows the way on when the server answers %i', async (status, text) => {
    open(URL_OF_PAGE, {
      ...asUser(RAHIM),
      'GET /trips/1/seat-map': () => error(status, text),
    });

    expect(await heading('This link does not work')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Search for a train' }),
    ).toBeInTheDocument();
  });

  describe('live updates (R13)', () => {
    it('shows a seat in progress, and free again, without a reload', async () => {
      const backend = openSeats();
      await seat('NEO-1, Available');
      expect(openSocket().sent).toEqual([]);
      act(() => openSocket().receive('connect'));
      expect(openSocket().sent).toEqual([['watch', 1]]);

      await somebodyTakes(backend, { 1: 'IN_PROGRESS' });
      expect(
        await screen.findByRole(
          'button',
          { name: 'NEO-1, In progress' },
          { timeout: 3_000 },
        ),
      ).toBeDisabled();

      await somebodyTakes(backend, {});
      expect(
        await screen.findByRole(
          'button',
          { name: 'NEO-1, Available' },
          { timeout: 3_000 },
        ),
      ).toBeEnabled();
    });

    it('says when the line is lost, and loads the map again after it', async () => {
      const backend = openSeats();
      await seat('NEO-1, Available');

      act(() => openSocket().receive('disconnect'));
      expect(screen.getByText(/No live updates right now/)).toBeInTheDocument();
      // This change came while nobody could tell us.
      backend.taken = { 1: 'BOOKED' };
      act(() => openSocket().receive('connect'));

      expect(await seat('NEO-1, Booked')).toBeInTheDocument();
      expect(screen.queryByText(/No live updates right now/)).toBeNull();
    });

    it('closes the line when the page closes', async () => {
      openSeats();
      await seat('NEO-1, Available');
      const socket = openSocket();

      fireEvent.click(screen.getByRole('link', { name: 'My bookings' }));

      await waitFor(() => expect(socket.isClosed).toBe(true));
    });
  });

  describe('somebody else was faster (Sakib, 2026-12-15)', () => {
    it('names the lost seat, and goes on with the others', async () => {
      const backend = openSeats();
      await choose('NEO-1');
      await choose('NEO-2');

      await somebodyTakes(backend, { 1: 'IN_PROGRESS' });

      const popup = within(await screen.findByRole('dialog'));
      expect(popup.getByText('NEO-1')).toBeInTheDocument();
      expect(popup.getByText('NEO-2')).toBeInTheDocument();
      clickButton('Continue with the remaining 1 seat', popup);
      await waitFor(() => expect(backend.requests).toHaveLength(1));
      expect(backend.requests[0].seats).toEqual([
        { coachId: 12, seatNumber: 2 },
      ]);
    });

    it('closes for "Select seats again", and keeps the others', async () => {
      const backend = openSeats();
      await choose('NEO-1');
      await choose('NEO-2');
      await somebodyTakes(backend, { 1: 'BOOKED' });
      const popup = within(await screen.findByRole('dialog'));

      clickButton('Select seats again', popup);

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('1 seat selected')).toBeInTheDocument();
      expect(backend.requests).toEqual([]);
    });

    it('offers no "Continue" when no chosen seat is left', async () => {
      const backend = openSeats();
      await choose('NEO-1');

      await somebodyTakes(backend, { 1: 'BOOKED' });

      const popup = within(await screen.findByRole('dialog'));
      expect(popup.getAllByRole('button')).toHaveLength(1);
    });

    it('asks too when the server refuses the hold', async () => {
      openSeats({
        hold: (backend) => {
          backend.taken = { 1: 'IN_PROGRESS' };
          return conflict('SEAT_TAKEN', 'Seat NEO-1 is taken.');
        },
      });
      await choose('NEO-1');
      await choose('NEO-2');

      clickButton('Continue');

      const popup = within(await screen.findByRole('dialog'));
      expect(popup.getByText('NEO-1')).toBeInTheDocument();
    });
  });

  it('shows the way to the bookings when another train is held', async () => {
    openSeats({
      hold: () => conflict('HOLD_ON_OTHER_TRAIN', 'You hold seats on a train.'),
    });
    await choose('NEO-1');

    clickButton('Continue');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You hold seats on a train.',
    );
    expect(
      screen.getByRole('link', { name: 'Open my bookings' }),
    ).toBeInTheDocument();
    // The seats are still chosen.
    expect(screen.getByText('1 seat selected')).toBeInTheDocument();
  });

  it('shows no seats any more when the railway cancels the train (R22.11)', async () => {
    const backend = openSeats();
    await choose('NEO-1');

    backend.change = { phase: 'CANCELLED' };
    act(() => openSocket().receive('seats.changed'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The railway has cancelled this train.',
    );
    expect(screen.queryByRole('button', { name: /NEO-1/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Continue/ })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Back to the trains' }),
    ).toBeInTheDocument();
  });
});
