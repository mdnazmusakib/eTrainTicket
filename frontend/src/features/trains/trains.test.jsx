import { screen } from '@testing-library/react';

import {
  asGuest,
  clickButton,
  clickLink,
  error,
  fill,
  heading,
  open,
} from '../../../tests/openApp';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

const TURNA = { number: 741, nameEn: 'Turna', nameBn: 'তূর্ণা' };
const SUBARNA = { number: 701, nameEn: 'Subarna Express', nameBn: 'সুবর্ণ' };
const TIMETABLE = {
  ...TURNA,
  offDay: null,
  rating: { average: 5, count: 1 },
  stops: [
    {
      code: 'CGP',
      nameEn: 'Chattogram',
      nameBn: 'চট্টগ্রাম',
      km: 0,
      arrival: null,
      departure: '23:30',
    },
    {
      code: 'FNN',
      nameEn: 'Feni',
      nameBn: 'ফেনী',
      km: 90,
      arrival: '00:50+1',
      departure: '00:52+1',
    },
    {
      code: 'DAC',
      nameEn: 'Dhaka',
      nameBn: 'ঢাকা',
      km: 346,
      arrival: '05:10+1',
      departure: null,
    },
  ],
};
const openTrains = (url, routes) =>
  open(url, {
    ...asGuest,
    'GET /trains': () => [200, { trains: [SUBARNA, TURNA] }],
    'GET /trains/741': () => [200, { train: TIMETABLE }],
    ...routes,
  });
const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.cells].map((cell) => cell.textContent));

const suggestions = () =>
  screen
    .getAllByRole('link')
    .filter((link) => /^\/trains\/\d/.test(link.getAttribute('href')))
    .map((link) => link.getAttribute('href'));
const openSearch = async (routes) => {
  openTrains('/trains', routes);
  await screen.findByLabelText('Train name or number');
};

describe('train information (R20)', () => {
  it('starts with the search field, without a long list', async () => {
    await openSearch();

    expect(suggestions()).toEqual([]);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it.each([
    [{ average: 5, count: 1 }, '5.0 out of 5 · 1 rating'],
    [null, 'No ratings yet'],
  ])('shows the rating %j (R11.5)', async (rating, text) => {
    openTrains('/trains/741', {
      'GET /trains/741': () => [200, { train: { ...TIMETABLE, rating } }],
    });

    const header = (await heading('Turna (741)')).closest('header');

    expect(header).toHaveTextContent(text);
  });

  it.each([
    ['a number', '741'],
    ['a part of the English name', 'turn'],
    ['a part of the Bangla name', 'তূর্'],
  ])('finds a train by %s, and shows its route here', async (_, text) => {
    await openSearch();

    fill({ 'Train name or number': text });
    expect(suggestions()).toEqual(['/trains/741']);
    clickButton('Show train');

    expect(await heading('Turna (741)')).toBeInTheDocument();
    expect(screen.getByLabelText('Train name or number')).toHaveValue('');
  });

  it('opens a train with a click on a suggestion', async () => {
    await openSearch();

    fill({ 'Train name or number': '7' });
    expect(suggestions()).toEqual(['/trains/701', '/trains/741']);
    clickLink(/Turna/);

    expect(await heading('Turna (741)')).toBeInTheDocument();
  });

  it('asks which train, and says when there is none', async () => {
    await openSearch();

    fill({ 'Train name or number': '7' });
    clickButton('Show train');
    expect(screen.getByText('Please choose one train.')).toBeInTheDocument();
    fill({ 'Train name or number': 'xyz' });

    expect(
      screen.getByText('No train has this name or number.'),
    ).toBeInTheDocument();
  });

  it('shows at most 8 suggestions', async () => {
    const trains = Array.from({ length: 20 }, (_, index) => ({
      number: 700 + index,
      nameEn: `Train ${index}`,
      nameBn: 'ট্রেন',
    }));
    await openSearch({ 'GET /trains': () => [200, { trains }] });

    fill({ 'Train name or number': 'train' });

    expect(suggestions()).toHaveLength(8);
    expect(screen.getByText(/20 trains found/)).toBeInTheDocument();
  });

  it('shows every stop in route order, with times and km', async () => {
    openTrains('/trains/741');
    await heading('Turna (741)');

    expect(rows()).toEqual([
      ['Chattogram চট্টগ্রাম', '–', '23:30', '0'],
      ['Feni ফেনী', '00:50+1 day', '00:52+1 day', '90'],
      ['Dhaka ঢাকা', '05:10+1 day', '–', '346'],
    ]);
  });

  it('shows a holiday train with its period (R2.3)', async () => {
    const holiday = { firstDate: '2026-12-20', lastDate: '2026-12-25' };
    openTrains('/trains/741', {
      'GET /trains/741': () => [200, { train: { ...TIMETABLE, holiday } }],
    });

    expect(await screen.findByText('Holiday train')).toBeInTheDocument();
    expect(screen.getByText('Runs only').nextSibling).toHaveTextContent(
      'Sun, 20 Dec 2026 to Fri, 25 Dec 2026',
    );
    expect(screen.queryByText('Runs every day')).not.toBeInTheDocument();
  });

  it('shows the travel time, the distance and the off day', async () => {
    openTrains('/trains/741');
    await heading('Turna (741)');

    expect(screen.getByText('5 h 40 min')).toBeInTheDocument();
    expect(screen.getByText('346 km, 3 stations')).toBeInTheDocument();
    expect(screen.getByText('Runs every day')).toBeInTheDocument();
  });

  it.each([
    [0, 'Sunday'],
    [5, 'Friday'],
  ])('shows off day %i as %s', async (offDay, name) => {
    openTrains('/trains/741', {
      'GET /trains/741': () => [200, { train: { ...TIMETABLE, offDay } }],
    });

    expect(
      await screen.findByText(new RegExp(`Does not run on ${name}`)),
    ).toBeInTheDocument();
  });

  it('says so when there is no train with this number', async () => {
    openTrains('/trains/999', {
      'GET /trains/999': () =>
        error(404, 'There is no train with this number.'),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There is no train with this number.',
    );
  });
});
