import { fireEvent, screen, within } from '@testing-library/react';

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
const LIST = 'GET /organizer/extra-coaches';
const ADD = 'POST /organizer/extra-coaches';
const REMOVE = 'DELETE /organizer/extra-coaches/4';
const PLAN = {
  id: 4,
  train: { number: 703, nameEn: 'Mahanagar Godhuli' },
  class: 'SHOVAN',
  coachCount: 2,
  firstDate: '2026-12-20',
  lastDate: '2026-12-25',
  isRemoved: false,
  codes: ['XTRA-KA', 'XTRA-KHA'],
  busyDates: [],
};
const REMOVE_BUTTON = /^Remove XTRA coaches of train 703, Shovan/;

const openPage = (plans, routes) =>
  open('/organizer', {
    ...asUser(ORGANIZER),
    [LIST]: () => [200, { plans }],
    ...routes,
  });
const fillForm = () =>
  fill({
    'Train number': '703',
    Class: 'SHOVAN',
    'Number of coaches': '2',
    'First day': '2026-12-20',
    'Last day': '2026-12-25',
  });

// The dates of this file stay the same, so "today" must stay the same too. Without
// this, the tests fail when 20 December 2026 is over.
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-14T06:00:00Z'));
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('XTRA coaches page (R25.1)', () => {
  it('adds coaches for a period, and shows them in the list', async () => {
    const sent = [];
    openPage([], {
      [ADD]: ({ body }) => {
        sent.push(body);
        return [201, { plans: [PLAN] }];
      },
    });
    await heading('XTRA coaches');
    expect(screen.getByText('No train has XTRA coaches.')).toBeInTheDocument();
    expect(screen.getByText(/not refundable/)).toBeInTheDocument();

    fillForm();
    clickButton('Add XTRA coaches');

    const item = (await heading('Mahanagar Godhuli (703)')).closest('li');
    expect(item).toHaveTextContent('Shovan, 2 coaches: XTRA-KA, XTRA-KHA');
    expect(item).toHaveTextContent(/20 Dec.* to .*25 Dec/);
    expect(sent).toEqual([
      {
        trainNumber: 703,
        class: 'SHOVAN',
        coachCount: 2,
        firstDate: '2026-12-20',
        lastDate: '2026-12-25',
      },
    ]);
    expect(screen.getByText('The XTRA coaches are added.')).toBeInTheDocument();
    expect(screen.getByLabelText('Train number')).toHaveValue('');
  });

  it('shows what is wrong next to the field, and keeps the values', async () => {
    openPage([], {
      [ADD]: () =>
        error(400, 'Some fields are not correct.', {
          class: 'has berths, and these are only for night trains',
        }),
    });
    await heading('XTRA coaches');

    fillForm();
    clickButton('Add XTRA coaches');

    expect(await screen.findByLabelText('Class')).toHaveValue('SHOVAN');
    expect(
      await screen.findByText(/only for night trains/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Class')).toBeInvalid();
  });

  it('removes the coaches', async () => {
    openPage([PLAN], {
      [REMOVE]: () => [200, { removedCoaches: 12, keptCoaches: 0, plans: [] }],
    });

    fireEvent.click(await screen.findByRole('button', { name: REMOVE_BUTTON }));

    expect(
      await screen.findByText('The XTRA coaches are removed.'),
    ).toBeInTheDocument();
    expect(screen.getByText('No train has XTRA coaches.')).toBeInTheDocument();
  });

  it('says which coaches stay because of passengers', async () => {
    const rest = { ...PLAN, isRemoved: true, busyDates: ['2026-12-21'] };
    openPage([PLAN], {
      [REMOVE]: () => [
        200,
        { removedCoaches: 11, keptCoaches: 1, plans: [rest] },
      ],
    });

    fireEvent.click(await screen.findByRole('button', { name: REMOVE_BUTTON }));

    expect(
      await screen.findByText(
        '11 coaches removed. 1 coach with passengers stays on the train.',
      ),
    ).toBeInTheDocument();
    const item = within(
      screen.getByRole('heading', { name: /703/ }).closest('li'),
    );
    expect(
      item.getByText(/Days with passengers: .*21 Dec/),
    ).toBeInTheDocument();
    expect(item.getByText(/Only coaches with passengers/)).toBeInTheDocument();
    expect(item.getByRole('button', { name: REMOVE_BUTTON })).toBeEnabled();
  });

  it('shows why a removal did not work', async () => {
    openPage([PLAN], { [REMOVE]: () => error(500, 'Something went wrong.') });

    fireEvent.click(await screen.findByRole('button', { name: REMOVE_BUTTON }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: REMOVE_BUTTON }),
    ).toBeEnabled();
  });

  it.each(['/organizer', '/organizer/trips'])(
    'a passenger cannot open %s',
    async (url) => {
      open(url, asUser(RAHIM));

      expect(await heading('No access')).toBeInTheDocument();
    },
  );
});
