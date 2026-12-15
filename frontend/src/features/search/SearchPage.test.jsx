import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

import {
  PASSWORD,
  RAHIM,
  asGuest,
  asUser,
  clickButton,
  error,
  fill,
  heading,
  open,
  session,
} from '../../../tests/openApp';
import { DAY_TRAIN } from '../../../tests/travelData';

const realFetch = global.fetch;

beforeEach(() => {
  // Only the clock stands still: Monday, 14 December 2026, 12:00 in Dhaka.
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-14T06:00:00Z'));
  localStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
  global.fetch = realFetch;
});

const url = (change) =>
  `/search?${new URLSearchParams({ from: 'CGP', to: 'DAC', date: '2026-12-20', class: 'SNIGDHA', ...change })}`;
const openSearch = (change, routes) =>
  open(url(change), { ...asUser(RAHIM), ...routes });
const trainCard = async (name) => within((await heading(name)).closest('li'));

describe('SearchPage', () => {
  it('sends a guest to the login, and back to the same search (R2.2)', async () => {
    const tokens = [];
    openSearch(
      {},
      {
        ...asGuest,
        'POST /auth/login': () => session(RAHIM),
        'GET /trips': ({ token }) => {
          tokens.push(token);
          return [200, { trips: [DAY_TRAIN] }];
        },
      },
    );
    await heading('Log in');
    expect(tokens).toEqual([]);

    fill({ 'Mobile number': RAHIM.phone, Password: PASSWORD });
    clickButton('Log in');

    expect(await heading('Chattogram to Dhaka')).toBeInTheDocument();
    expect(await heading('Subarna Express (701)')).toBeInTheDocument();
    expect(tokens).toEqual(['token-1']);
  });

  it('shows every train with times, fares and free seats (R2.6)', async () => {
    openSearch();

    const day = await trainCard('Subarna Express (701)');
    expect(day.getByText(/07:00/)).toHaveTextContent('07:00');
    expect(day.getByText(/12:30/)).toBeInTheDocument();
    expect(day.getByText(/855/).closest('li')).toHaveTextContent(
      /Snigdha.*855.*110 seats free/,
    );
    expect(day.getByText(/285/).closest('li')).toHaveTextContent(
      /Shovan.*285.*1 seat free/,
    );
  });

  it('asks the backend only once', async () => {
    openSearch();
    await heading('Subarna Express (701)');

    const calls = global.fetch.mock.calls.filter(([path]) =>
      path.startsWith('/api/trips'),
    );
    expect(calls).toHaveLength(1);
  });

  it('shows when a train arrives on the next day', async () => {
    openSearch();

    const night = await trainCard('Turna (741)');

    expect(night.getByText(/05:10/)).toHaveTextContent('05:10 (+1 day)');
  });

  it('shows a train without free seats, with a tag', async () => {
    openSearch();

    const night = await trainCard('Turna (741)');
    const day = await trainCard('Subarna Express (701)');

    expect(night.getByText('No seats available')).toBeInTheDocument();
    expect(day.queryByText('No seats available')).not.toBeInTheDocument();
  });

  it('shows a train without the chosen class, with a tag and its other classes', async () => {
    openSearch({ class: 'AC_B' });

    const day = await trainCard('Subarna Express (701)');
    const night = await trainCard('Turna (741)');

    expect(
      day.getByText('This class is not on this train'),
    ).toBeInTheDocument();
    expect(day.getByText(/110 seats free/)).toBeInTheDocument();
    expect(
      night.queryByText('This class is not on this train'),
    ).not.toBeInTheDocument();
  });

  it('marks the chosen class', async () => {
    openSearch();

    const day = await trainCard('Subarna Express (701)');

    expect(day.getByText('Your class').closest('li')).toHaveTextContent(
      'Snigdha',
    );
  });

  it('changes the class with one click, without a new search', async () => {
    openSearch();
    const day = await trainCard('Subarna Express (701)');

    fireEvent.click(day.getByRole('button', { name: /Shovan/ }));

    expect(
      await screen.findByText('Sun, 20 Dec 2026, Shovan'),
    ).toBeInTheDocument();
    expect(day.getByRole('button', { name: /Shovan/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The other train has no Shovan coach.
    const night = await trainCard('Turna (741)');
    expect(
      night.getByText('This class is not on this train'),
    ).toBeInTheDocument();
    const searches = global.fetch.mock.calls.filter(([path]) =>
      path.startsWith('/api/trips'),
    );
    expect(searches).toHaveLength(1);
  });

  it('shows the seat layout of the chosen class, and changes with the class', async () => {
    openSearch();
    const day = await trainCard('Subarna Express (701)');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();

    fireEvent.click(day.getByRole('button', { name: 'Show seat layout' }));
    const snigdha = await day.findByRole('img', {
      name: 'One Snigdha coach with 3 places',
    });
    expect(snigdha).toHaveTextContent('321');
    expect(day.getByText(/cannot choose a seat yet/)).toBeInTheDocument();
    fireEvent.click(day.getByRole('button', { name: /Shovan/ }));

    expect(
      await day.findByRole('img', { name: 'One Shovan coach with 2 places' }),
    ).toBeInTheDocument();
  });

  it('opens only one layout, and closes it again', async () => {
    openSearch();
    const day = await trainCard('Subarna Express (701)');
    const night = await trainCard('Turna (741)');

    fireEvent.click(day.getByRole('button', { name: 'Show seat layout' }));
    fireEvent.click(night.getByRole('button', { name: 'Show seat layout' }));
    await night.findByRole('img');
    expect(screen.getAllByRole('img')).toHaveLength(1);
    fireEvent.click(night.getByRole('button', { name: 'Hide seat layout' }));

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('goes to the next and the previous day, and keeps the class (R18.2)', async () => {
    const days = [];
    openSearch(
      {},
      {
        'GET /trips': ({ query }) => {
          days.push(query.date);
          return [200, { trips: [DAY_TRAIN] }];
        },
      },
    );
    await heading('Subarna Express (701)');

    clickButton('Next day');
    await screen.findByText(/Mon, 21 Dec 2026/);
    await heading('Subarna Express (701)');
    clickButton('Previous day');
    await screen.findByText(/Sun, 20 Dec 2026/);

    expect(days).toEqual(expect.arrayContaining(['2026-12-20', '2026-12-21']));
    expect(await screen.findByText('Your class')).toBeInTheDocument();
  });

  it.each([
    ['today', '2026-12-14', 'Previous day', 'Next day'],
    ['the last day on sale', '2026-12-24', 'Next day', 'Previous day'],
  ])('stops at %s', async (_, date, closed, opened) => {
    openSearch({ date });
    await heading('Subarna Express (701)');

    expect(screen.getByRole('button', { name: closed })).toBeDisabled();
    expect(screen.getByRole('button', { name: opened })).toBeEnabled();
  });

  it('never shows the trains of another day when an old answer is late', async () => {
    let sendOldAnswer;
    openSearch(
      {},
      {
        'GET /trips': ({ query }) =>
          query.date === '2026-12-20'
            ? new Promise((resolve) => {
                sendOldAnswer = () => resolve([200, { trips: [DAY_TRAIN] }]);
              })
            : [200, { trips: [] }],
      },
    );
    await waitFor(() => expect(sendOldAnswer).toBeDefined());
    fireEvent.click(await screen.findByRole('button', { name: 'Next day' }));
    await screen.findByText(/No train runs/);

    // act waits until React has drawn the page again.
    await act(async () => {
      sendOldAnswer();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(screen.queryByText(/Subarna/)).not.toBeInTheDocument();
  });

  it('says so when no train runs', async () => {
    openSearch({}, { 'GET /trips': () => [200, { trips: [] }] });

    expect(await screen.findByText(/No train runs/)).toBeInTheDocument();
  });

  it('shows the error of the backend', async () => {
    openSearch(
      {},
      { 'GET /trips': () => error(429, 'Too many searches. Please wait.') },
    );

    expect(
      await screen.findByText('Too many searches. Please wait.'),
    ).toHaveAttribute('role', 'alert');
  });

  it.each([
    ['an unknown station', { from: 'XYZ' }],
    ['an unknown class', { class: 'VIP' }],
    ['a day that is over', { date: '2026-12-13' }],
    ['no date', { date: '' }],
  ])('a link with %s shows the form, not a broken page', async (_, change) => {
    openSearch(change);

    expect(await heading('Find a train')).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('changes the search on the same page (R18.1)', async () => {
    openSearch();
    await heading('Subarna Express (701)');

    fireEvent.click(screen.getByText('Change search'));
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: 'Feni' },
    });
    await waitFor(() => expect(screen.getByLabelText('Class')).toBeEnabled());
    clickButton('Search trains');

    expect(await heading('Feni to Dhaka')).toBeInTheDocument();
  });
});
