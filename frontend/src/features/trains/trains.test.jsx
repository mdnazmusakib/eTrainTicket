import { screen } from '@testing-library/react';

import {
  asGuest,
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

describe('train pages (R20)', () => {
  it('finds a train by number, and opens its timetable', async () => {
    openTrains('/trains');
    await screen.findByRole('link', { name: 'Subarna Express (701)' });

    fill({ 'Train name or number': '74' });
    expect(screen.queryByText(/Subarna/)).not.toBeInTheDocument();
    clickLink('Turna (741)');

    expect(await heading('Turna (741)')).toBeInTheDocument();
    expect(screen.getByText(/Runs every day/)).toBeInTheDocument();
  });

  it('shows every stop in route order, with times and km', async () => {
    openTrains('/trains/741');
    await heading('Turna (741)');

    expect(rows()).toEqual([
      ['Chattogram চট্টগ্রাম', '–', '23:30', '0'],
      ['Feni ফেনী', '00:50+1', '00:52+1', '90'],
      ['Dhaka ঢাকা', '05:10+1', '–', '346'],
    ]);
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
