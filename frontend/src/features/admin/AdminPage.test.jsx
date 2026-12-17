import { fireEvent, screen, within } from '@testing-library/react';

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

const realFetch = global.fetch;
const ADMIN = { ...RAHIM, id: 9, name: 'Demo Admin', role: 'ADMIN' };
const SEARCH = `GET /admin/users?phone=${RAHIM.phone}`;

const foundUser = () =>
  screen.findByRole('region', { name: 'Found user' }).then(within);

/** Logs in as the admin and searches for Rahim. */
async function search(routes) {
  open('/', {
    ...asUser(ADMIN),
    [SEARCH]: () => [200, { user: RAHIM }],
    ...routes,
  });
  await screen.findByText(ADMIN.name);
  clickLink('User roles');
  await heading('User roles');
  fill({ 'Mobile number': RAHIM.phone });
  clickButton('Find user');
}

afterEach(() => {
  global.fetch = realFetch;
});

describe('admin page (R1.6)', () => {
  it('finds a user and changes the role', async () => {
    const onChange = jest.fn(({ body }) => [
      200,
      { user: { ...RAHIM, ...body } },
    ]);
    await search({ 'PATCH /admin/users/1/role': onChange });
    const box = await foundUser();
    expect(box.getByText(RAHIM.name)).toBeInTheDocument();

    fireEvent.change(box.getByLabelText('New role'), {
      target: { value: 'TTE' },
    });
    clickButton('Save role', box);

    expect(await box.findByText('The role is saved.')).toBeVisible();
    expect(box.getByText('TTE', { selector: 'strong' })).toBeInTheDocument();
    expect(onChange.mock.calls[0][0].body).toEqual({ role: 'TTE' });
  });

  it('never offers the role ADMIN', async () => {
    await search();
    const box = await foundUser();

    expect(
      box.getAllByRole('option').map(({ textContent }) => textContent),
    ).toEqual(['Passenger', 'Organizer', 'Counter staff', 'TTE']);
  });

  it('shows no role form for the admin', async () => {
    await search({ [SEARCH]: () => [200, { user: ADMIN }] });
    const box = await foundUser();

    expect(box.queryByRole('button')).toBeNull();
  });

  it('explains why an unverified user gets no staff role', async () => {
    await search({
      'PATCH /admin/users/1/role': () =>
        error(409, 'This user must verify the email first.'),
    });
    const box = await foundUser();

    clickButton('Save role', box);

    expect(await box.findByRole('alert')).toHaveTextContent(
      'must verify the email first',
    );
  });

  it('removes the last user when the next search finds nobody', async () => {
    let answer = [200, { user: RAHIM }];
    await search({ [SEARCH]: () => answer });
    await foundUser();

    answer = error(404, 'No user has this phone number.');
    clickButton('Find user');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No user has this phone number.',
    );
    expect(screen.queryByRole('region')).toBeNull();
  });

  it.each(['USER', 'TTE', 'ORGANIZER', 'COUNTER_STAFF'])(
    'is closed for %s',
    async (role) => {
      open('/admin', asUser({ ...RAHIM, role }));

      expect(await heading('No access')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'User roles' })).toBeNull();
    },
  );
});
