import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import {
  RAHIM,
  asUser,
  clickButton,
  error,
  fill,
  heading,
  open,
} from '../../../tests/openApp';

const ORGANIZER = { ...RAHIM, role: 'ORGANIZER' };
const stop = (code, nameEn, arrival, departure, km) => ({
  code,
  nameEn,
  nameBn: nameEn,
  km,
  arrival,
  departure,
});
const TURNA = {
  number: 741,
  nameEn: 'Turna',
  nameBn: 'তূর্ণা',
  offDay: null,
  holiday: null,
  rating: null,
  stops: [
    stop('CGP', 'Chattogram', null, '23:30', 0),
    stop('FNN', 'Feni', '00:50+1', '00:52+1', 75),
    stop('DAC', 'Dhaka', '05:10+1', null, 280),
  ],
};
const EID = {
  number: 901,
  nameEn: 'Eid Special',
  from: 'Chattogram',
  to: 'Dhaka',
  startTime: '23:30',
  firstDate: '2026-12-20',
  lastDate: '2026-12-22',
  isRemoved: false,
  coaches: [
    { class: 'AC_B', count: 1 },
    { class: 'SHOVAN', count: 6 },
  ],
  busyDates: [],
};

/** Opens the page. The fake backend keeps every question for a new timetable. */
function openPage(trains, routes) {
  const previews = [];
  open('/organizer/holiday-trains', {
    ...asUser(ORGANIZER),
    'GET /organizer/holiday-trains': () => [200, { trains }],
    'GET /trains': () => [200, { trains: [TURNA, { ...EID, nameBn: 'ঈদ' }] }],
    'GET /trains/741': () => [200, { train: TURNA }],
    'GET /organizer/holiday-trains/preview': ({ query }) => {
      previews.push(query);
      const isNight = query.startTime > '20:00';
      return [
        200,
        {
          isNight,
          stops: TURNA.stops.map((one) => ({
            ...one,
            departure: one.departure && `${query.startTime}`,
            arrival: '12:34',
          })),
        },
      ];
    },
    ...routes,
  });
  return previews;
}
const chooseTrain = async () => {
  await heading('Holiday trains');
  fireEvent.change(await screen.findByLabelText('Copy the route of'), {
    target: { value: '741' },
  });
  await screen.findByLabelText('Start time');
};
const removeButton = () =>
  screen.findByRole('button', { name: 'Remove holiday train 901' });

// The dates of this file stay the same, so "today" must stay the same too. Without
// this, the tests fail when 20 December 2026 is over.
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-14T06:00:00Z'));
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('holiday trains page (R2.3)', () => {
  it('only normal trains can be copied', async () => {
    openPage([]);
    await heading('Holiday trains');

    const list = await screen.findByLabelText('Copy the route of');
    expect(
      within(list)
        .getAllByRole('option')
        .map(({ textContent }) => textContent),
    ).toEqual(['Choose a train', '741 Turna']);
    expect(screen.getByText('There are no holiday trains.')).toBeVisible();
  });

  it('creates a train, and shows it in the list', async () => {
    const sent = [];
    openPage([], {
      'POST /organizer/holiday-trains': ({ body }) => {
        sent.push(body);
        return [201, { number: 901, trains: [EID] }];
      },
    });
    await chooseTrain();
    // The time of the old train is there at first.
    expect(screen.getByLabelText('Start time')).toHaveValue('23:30');
    fireEvent.click(screen.getByRole('checkbox', { name: /Feni/ }));
    await waitFor(() =>
      expect(screen.getByLabelText('AC Berth')).toBeEnabled(),
    );

    fill({
      'Name in English': 'Eid Special',
      'Name in Bangla': 'ঈদ স্পেশাল',
      'AC Berth': '1',
      Shovan: '6',
      'First day': '2026-12-20',
      'Last day': '2026-12-22',
    });
    clickButton('Create holiday train');

    const item = (await heading('Eid Special (901)')).closest('li');
    expect(item).toHaveTextContent('Chattogram to Dhaka, starts at 23:30');
    expect(item).toHaveTextContent('Coaches: 1 AC Berth, 6 Shovan');
    expect(
      screen.getByText('Holiday train 901 is created.'),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      {
        copyFrom: 741,
        nameEn: 'Eid Special',
        nameBn: 'ঈদ স্পেশাল',
        startTime: '23:30',
        stations: ['CGP', 'DAC'],
        coaches: { AC_B: 1, SNIGDHA: 0, SHOVAN: 6 },
        firstDate: '2026-12-20',
        lastDate: '2026-12-22',
      },
    ]);
    // Ready for the next train.
    expect(screen.getByLabelText('Copy the route of')).toHaveValue('');
  });

  it('a new start time shows new times, and takes the berths away by day', async () => {
    const previews = openPage([]);
    await chooseTrain();
    await waitFor(() =>
      expect(screen.getByLabelText('AC Berth')).toBeEnabled(),
    );

    fill({ 'Start time': '08:00' });

    await waitFor(() =>
      expect(
        screen.getByRole('checkbox', { name: /Chattogram.*08:00/ }),
      ).toBeChecked(),
    );
    expect(screen.getByLabelText('AC Berth')).toBeDisabled();
    expect(previews.at(-1)).toEqual({
      copyFrom: '741',
      startTime: '08:00',
      stations: 'CGP,FNN,DAC',
    });
  });

  it('without the first station, it starts with the time of the next one', async () => {
    openPage([]);
    await chooseTrain();

    fireEvent.click(screen.getByRole('checkbox', { name: /Chattogram/ }));
    expect(screen.getByLabelText('Start time')).toHaveValue('00:52');

    fireEvent.click(screen.getByRole('checkbox', { name: /Feni/ }));
    expect(
      screen.getByText('Please keep at least 2 stations.'),
    ).toBeInTheDocument();
  });

  it('shows what is wrong next to the field, and keeps the values', async () => {
    openPage([], {
      'POST /organizer/holiday-trains': () =>
        error(400, 'Some fields are not correct.', {
          nameBn: 'must be in Bangla',
          coaches: 'must be 1 to 21 coaches, all classes together',
        }),
    });
    await chooseTrain();
    fill({
      'Name in English': 'Eid Special',
      'Name in Bangla': 'Eid',
      'First day': '2026-12-20',
      'Last day': '2026-12-20',
    });

    clickButton('Create holiday train');

    expect(await screen.findByText('must be in Bangla')).toBeInTheDocument();
    expect(screen.getByText(/must be 1 to 21 coaches/)).toBeInTheDocument();
    expect(screen.getByLabelText('Name in English')).toHaveValue('Eid Special');
  });

  it('removes a train', async () => {
    openPage([EID], {
      'DELETE /organizer/holiday-trains/901': () => [
        200,
        { removedDays: 3, keptDays: 0, trains: [] },
      ],
    });

    fireEvent.click(await removeButton());

    expect(
      await screen.findByText('Holiday train 901 is removed.'),
    ).toBeInTheDocument();
    expect(screen.getByText('There are no holiday trains.')).toBeVisible();
  });

  it('says which days stay, and what to do with them', async () => {
    const rest = { ...EID, isRemoved: true, busyDates: ['2026-12-21'] };
    openPage([EID], {
      'DELETE /organizer/holiday-trains/901': () => [
        200,
        { removedDays: 2, keptDays: 1, trains: [rest] },
      ],
    });

    fireEvent.click(await removeButton());

    expect(
      await screen.findByText(
        '2 days removed. 1 day with passengers stays. You can cancel it on the page "Trips".',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Days with passengers: .*21 Dec/)).toBeVisible();
    expect(screen.getByText(/It runs only on days with/)).toBeVisible();
  });

  it('a passenger cannot open it', async () => {
    open('/organizer/holiday-trains', asUser(RAHIM));

    expect(await heading('No access')).toBeInTheDocument();
  });
});
