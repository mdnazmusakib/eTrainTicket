import { screen, waitFor, within } from '@testing-library/react';

import { countCalls } from '../../../tests/fakeBackend';
import {
  RAHIM,
  asGuest,
  asUser,
  clickButton,
  clickLink,
  error,
  fill,
  heading,
  open,
} from '../../../tests/openApp';
import { NIGHT_TRAIN } from '../../../tests/travelData';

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

const ROUTE = { From: 'Chattogram', To: 'Dhaka', Date: '2026-12-20' };
const openHome = async (routes) => {
  open('/', { ...asGuest, ...routes });
  await screen.findByLabelText('From');
};
const classField = () => screen.getByLabelText('Class');
const classNames = () =>
  within(classField())
    .getAllByRole('option')
    .map((option) => option.textContent);
const search = async (values = ROUTE) => {
  fill(values);
  await waitFor(() => expect(classField()).toBeEnabled());
  fill({ Class: 'SNIGDHA' });
  clickButton('Search trains');
};

describe('search form', () => {
  it('offers the class only after From, To and the date', async () => {
    await openHome();

    expect(classField()).toBeDisabled();
    fill({ From: 'Chattogram', To: 'Dhaka' });
    expect(classField()).toBeDisabled();
    expect(
      screen.getByText('Choose From, To and the date first.'),
    ).toBeInTheDocument();
    fill({ Date: '2026-12-20' });

    await waitFor(() => expect(classField()).toBeEnabled());
  });

  it('offers only the classes that run on this route on this day', async () => {
    await openHome({ 'GET /trips': () => [200, { trips: [NIGHT_TRAIN] }] });

    fill(ROUTE);
    await waitFor(() => expect(classField()).toBeEnabled());

    expect(classNames()).toEqual(['Choose a class', 'AC Berth', 'Snigdha']);
  });

  it('describes the chosen class (R6.3)', async () => {
    await openHome();
    fill(ROUTE);
    await waitFor(() => expect(classField()).toBeEnabled());

    fill({ Class: 'SHOVAN' });

    expect(screen.getByText('A simple bench.')).toBeInTheDocument();
  });

  it('suggests every station in English and Bangla (R18.4)', async () => {
    await openHome();

    const list = document.getElementById(
      screen.getByLabelText('From').getAttribute('list'),
    );

    expect(
      [...list.children].map(({ value, label }) => [value, label]),
    ).toContainEqual(['Feni', 'ফেনী']);
  });

  it.each([
    ['Bangla names', { From: 'চট্টগ্রাম', To: 'ঢাকা' }],
    ['small letters and spaces', { From: ' chattogram ', To: 'DHAKA' }],
  ])('understands %s', async (_, names) => {
    await openHome();

    await search({ ...ROUTE, ...names });

    expect(await heading('Chattogram to Dhaka')).toBeInTheDocument();
  });

  it('refuses an unknown station and the same station twice', async () => {
    await openHome();

    fill({ ...ROUTE, From: 'London' });
    clickButton('Search trains');
    expect(
      screen.getByText('Please choose a station from the list.'),
    ).toBeInTheDocument();
    fill({ From: 'Dhaka' });

    expect(
      screen.getByText('Please choose another station.'),
    ).toBeInTheDocument();
    expect(classField()).toBeDisabled();
    expect(countCalls('/trips')).toBe(0);
  });

  it('allows only the days on sale in the calendar', async () => {
    await openHome();

    expect(screen.getByLabelText('Date')).toHaveAttribute('min', '2026-12-14');
    expect(screen.getByLabelText('Date')).toHaveAttribute('max', '2026-12-24');
    fill({ ...ROUTE, Date: '2026-12-25' });

    expect(classField()).toBeDisabled();
  });

  it('says so when no train runs on this day', async () => {
    await openHome({ 'GET /trips': () => [200, { trips: [] }] });

    fill(ROUTE);

    expect(await screen.findByText(/No train runs/)).toBeInTheDocument();
    expect(classField()).toBeDisabled();
  });
});

describe('last searches (R18.3)', () => {
  it('keeps the last 5 searches of a guest in the browser', async () => {
    const old = ['A', 'B', 'C', 'D', 'E'].map((to) => ({
      from: 'CGP',
      to,
      date: '2026-12-20',
      class: 'SHOVAN',
    }));
    localStorage.setItem('recentSearches', JSON.stringify(old));
    await openHome();

    await search();
    await heading('Chattogram to Dhaka');

    const saved = JSON.parse(localStorage.getItem('recentSearches'));
    expect(saved.map(({ to }) => to)).toEqual(['DAC', 'A', 'B', 'C', 'D']);
  });

  it('opens an old search again, with today when its day is over', async () => {
    localStorage.setItem(
      'recentSearches',
      JSON.stringify([
        { from: 'FNN', to: 'DAC', date: '2026-12-01', class: 'SNIGDHA' },
      ]),
    );
    await openHome();

    clickLink('Feni to Dhaka, Mon, 14 Dec 2026, Snigdha');

    expect(await heading('Feni to Dhaka')).toBeInTheDocument();
  });

  it('ignores a broken list in the browser', async () => {
    localStorage.setItem('recentSearches', '[{"from":5}, null]');

    await openHome();

    expect(screen.queryByText('Your last searches')).not.toBeInTheDocument();
  });

  it('uses the list of the account for a logged-in user, not the browser', async () => {
    const saved = [];
    localStorage.setItem(
      'recentSearches',
      JSON.stringify([
        { from: 'CGP', to: 'DAC', date: '2026-12-20', class: 'SHOVAN' },
      ]),
    );
    await openHome({
      ...asUser(RAHIM),
      'GET /recent-searches': () => [
        200,
        {
          searches: [
            { from: 'FNN', to: 'DAC', date: '2026-12-20', class: 'SHOVAN' },
          ],
        },
      ],
      'POST /recent-searches': ({ body, token }) => {
        saved.push({ body, token });
        return [204];
      },
    });
    expect(
      await screen.findByRole('link', { name: /Feni to Dhaka/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Chattogram to Dhaka/ }),
    ).not.toBeInTheDocument();

    await search();

    await heading('Chattogram to Dhaka');
    expect(saved).toEqual([
      {
        body: { from: 'CGP', to: 'DAC', date: '2026-12-20', class: 'SNIGDHA' },
        token: 'token-1',
      },
    ]);
    expect(localStorage.getItem('recentSearches')).toContain('SHOVAN');
  });

  it('searches also when the list cannot be loaded or saved', async () => {
    await openHome({
      ...asUser(RAHIM),
      'GET /recent-searches': () => error(500, 'Broken'),
      'POST /recent-searches': () => error(500, 'Broken'),
    });

    await search();

    expect(await heading('Chattogram to Dhaka')).toBeInTheDocument();
  });
});
