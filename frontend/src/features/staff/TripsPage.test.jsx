import { screen, within } from '@testing-library/react';

import {
  RAHIM,
  asUser,
  clickButton,
  error,
  fill,
  heading,
  open,
} from '../../../tests/openApp';
import { countCalls } from '../../../tests/fakeBackend';

const ADMIN = { ...RAHIM, role: 'ADMIN' };
const TRIP = {
  id: 7,
  train: { number: 703, nameEn: 'Mahanagar Godhuli' },
  from: 'Chattogram',
  to: 'Dhaka',
  departureAt: '2026-12-20T09:00:00.000Z',
  hasLeft: false,
  cancellation: null,
  paidBookings: 2,
  paidSeats: 3,
  paidPaisa: 120_900,
  holds: 1,
};
const CANCELLED = {
  ...TRIP,
  cancellation: {
    at: '2026-12-14T06:00:00.000Z',
    reason: 'Flood near Feni',
    by: 'Station Admin',
  },
  paidBookings: 0,
  paidSeats: 0,
  paidPaisa: 0,
  holds: 0,
};
const URL = '/admin/trips?date=2026-12-20&train=703';
const FIND = 'GET /admin/trips';
const CANCEL = 'POST /admin/trips/7/cancel';

const openTrips = (routes, url = URL) =>
  open(url, { ...asUser(ADMIN), ...routes });
const found = () => screen.findByRole('region', { name: 'Found train' });

describe('Trips page of the admin (R22.11)', () => {
  it('finds a train, and asks nothing before', async () => {
    const queries = [];
    openTrips(
      {
        [FIND]: ({ query }) => {
          queries.push(query);
          return [200, { trip: TRIP }];
        },
      },
      '/admin/trips',
    );
    await heading('Trips');
    expect(countCalls('/admin/trips')).toBe(0);

    fill({ Date: '2026-12-20', 'Train number': '703' });
    clickButton('Find train');

    expect(await found()).toHaveTextContent('Mahanagar Godhuli (703)');
    expect(queries).toEqual([{ date: '2026-12-20', train: '703' }]);
  });

  it('says what happens, asks for a reason, and then cancels', async () => {
    const sent = [];
    let trip = TRIP;
    openTrips({
      [FIND]: () => [200, { trip }],
      [CANCEL]: ({ body }) => {
        sent.push(body);
        trip = CANCELLED;
        return [200, { trip }];
      },
    });
    await found();

    clickButton('Cancel this train');

    const region = within(await found());
    expect(
      region.getByText(/3 seats in 2 bookings will be cancelled, and ৳1,209/),
    ).toBeInTheDocument();
    expect(region.getByText('You cannot undo this.')).toBeInTheDocument();
    expect(sent).toEqual([]);

    fill({ Reason: 'Flood near Feni' });
    clickButton('Yes, cancel this train');

    expect(
      await screen.findByText('This train is cancelled'),
    ).toBeInTheDocument();
    expect(sent).toEqual([{ reason: 'Flood near Feni' }]);
    expect(screen.getByText('Reason: Flood near Feni')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /cancel/i }),
    ).not.toBeInTheDocument();
  });

  it('changes nothing after "No, go back"', async () => {
    openTrips({ [FIND]: () => [200, { trip: TRIP }] });
    await found();

    clickButton('Cancel this train');
    clickButton('No, go back');

    expect(
      screen.getByRole('button', { name: 'Cancel this train' }),
    ).toBeInTheDocument();
  });

  it('shows the answer of the server when the train has just left', async () => {
    openTrips({
      [FIND]: () => [200, { trip: TRIP }],
      [CANCEL]: () => error(409, 'This train has already left.'),
    });
    await found();
    clickButton('Cancel this train');
    fill({ Reason: 'Flood near Feni' });
    clickButton('Yes, cancel this train');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This train has already left.',
    );
  });

  it('has no button for a train that has left', async () => {
    openTrips({ [FIND]: () => [200, { trip: { ...TRIP, hasLeft: true } }] });

    expect(await found()).toHaveTextContent('has left its first station');
    expect(
      screen.queryByRole('button', { name: 'Cancel this train' }),
    ).not.toBeInTheDocument();
  });

  it('says when some bookings are not cancelled yet', async () => {
    openTrips({
      [FIND]: () => [200, { trip: { ...CANCELLED, paidBookings: 4 } }],
    });

    expect(await found()).toHaveTextContent('4 bookings still to cancel');
  });

  it('says when the train does not run on this day', async () => {
    openTrips({ [FIND]: () => error(404, 'No such trip.') });

    expect(
      await screen.findByText(/does not run on this day/),
    ).toBeInTheDocument();
  });

  it('is not for passengers', async () => {
    open(URL, asUser(RAHIM));
    await screen.findByText(RAHIM.name);

    expect(countCalls('/admin/trips?date=2026-12-20&train=703')).toBe(0);
    expect(
      screen.queryByRole('heading', { name: 'Trips' }),
    ).not.toBeInTheDocument();
  });

  it('the organizer uses the own address', async () => {
    const sent = [];
    let trip = TRIP;
    open('/organizer/trips?date=2026-12-20&train=703', {
      ...asUser({ ...RAHIM, role: 'ORGANIZER' }),
      'GET /organizer/trips': () => [200, { trip }],
      'POST /organizer/trips/7/cancel': ({ body }) => {
        sent.push(body);
        trip = CANCELLED;
        return [200, { trip }];
      },
    });
    await found();

    clickButton('Cancel this train');
    fill({ Reason: 'Flood near Feni' });
    clickButton('Yes, cancel this train');

    expect(
      await screen.findByText('This train is cancelled'),
    ).toBeInTheDocument();
    expect(sent).toEqual([{ reason: 'Flood near Feni' }]);
  });
});
