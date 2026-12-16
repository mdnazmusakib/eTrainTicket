import { screen, within } from '@testing-library/react';

import { countCalls } from '../../../tests/fakeBackend';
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

const realFetch = global.fetch;
const NEW_EMAIL = 'rahim.new@example.com';

/** One box of the profile page. */
const section = (name) => within(screen.getByRole('region', { name }));

async function openProfile(routes, user = RAHIM) {
  open('/profile', { ...asUser(user), ...routes });
  await heading('Your profile');
}

afterEach(() => {
  global.fetch = realFetch;
});

describe('profile page', () => {
  it('needs a login', async () => {
    open('/profile', asGuest);

    expect(await heading('Log in')).toBeInTheDocument();
  });

  it('shows the email and the phone number', async () => {
    await openProfile();

    expect(section('Email').getByText(RAHIM.email)).toBeInTheDocument();
    expect(section('Mobile number').getByText(RAHIM.phone)).toBeInTheDocument();
  });

  describe('name', () => {
    it('saves a new name and shows it in the header', async () => {
      const onSave = jest.fn(({ body }) => [
        200,
        { user: { ...RAHIM, ...body } },
      ]);
      await openProfile({ 'PATCH /profile': onSave });
      expect(screen.getByLabelText('Full name')).toHaveValue(RAHIM.name);

      fill({ 'Full name': 'Rahim Khan' });
      clickButton('Save name');

      expect(await screen.findByText('Your name is saved.')).toBeVisible();
      expect(
        within(screen.getByRole('banner')).getByText('Rahim Khan'),
      ).toBeVisible();
      expect(onSave.mock.calls[0][0]).toEqual({
        body: { name: 'Rahim Khan' },
        token: 'token-1',
      });
    });

    it('shows the error at the field', async () => {
      await openProfile({
        'PATCH /profile': () =>
          error(400, 'Some fields are not correct.', {
            name: 'is too strange',
          }),
      });

      fill({ 'Full name': '123' });
      clickButton('Save name');

      await screen.findByRole('alert');
      expect(screen.getByLabelText('Full name')).toHaveAccessibleDescription(
        'is too strange',
      );
      expect(screen.queryByText('Your name is saved.')).toBeNull();
    });
  });

  // Both work the same way, so the same tests run for both.
  describe.each([
    ['Email', 'email', 'New email', NEW_EMAIL],
    ['Mobile number', 'phone', 'New mobile number', '01812345678'],
  ])('%s', (title, field, label, newValue) => {
    const path = `/profile/${field}`;

    async function requestChange(routes) {
      await openProfile({ [`POST ${path}`]: () => [204], ...routes });
      const box = section(title);
      fill({ [label]: newValue, 'Current password': PASSWORD }, box);
      clickButton('Send code', box);

      return box;
    }

    it('changes after the right code', async () => {
      const onRequest = jest.fn(() => [204]);
      const onConfirm = jest.fn(() => [
        200,
        { user: { ...RAHIM, [field]: newValue } },
      ]);
      const box = await requestChange({
        [`POST ${path}`]: onRequest,
        [`POST ${path}/confirm`]: onConfirm,
      });
      await box.findByLabelText('Code');
      // Nothing has changed yet.
      expect(box.getByText(RAHIM[field])).toBeInTheDocument();

      fill({ Code: '123456' }, box);
      clickButton('Confirm', box);

      expect(await box.findByText('The change is saved.')).toBeVisible();
      expect(box.getByText(newValue)).toBeInTheDocument();
      expect(onRequest.mock.calls[0][0].body).toEqual({
        [field]: newValue,
        currentPassword: PASSWORD,
      });
      expect(onConfirm.mock.calls[0][0].body).toEqual({ code: '123456' });
    });

    it('shows a wrong password and does not ask for a code', async () => {
      const box = await requestChange({
        [`POST ${path}`]: () =>
          error(400, 'The current password is wrong.', {
            currentPassword: 'is wrong',
          }),
      });

      await box.findByRole('alert');
      expect(
        box.getByLabelText('Current password'),
      ).toHaveAccessibleDescription('is wrong');
      expect(box.queryByLabelText('Code')).toBeNull();
    });

    it('shows a wrong code and keeps the old value', async () => {
      const box = await requestChange({
        [`POST ${path}/confirm`]: () => error(400, 'The code is wrong.'),
      });
      await box.findByLabelText('Code');

      fill({ Code: '123456' }, box);
      clickButton('Confirm', box);

      expect(await box.findByRole('alert')).toHaveTextContent(
        'The code is wrong.',
      );
      expect(box.getByText(RAHIM[field])).toBeInTheDocument();
    });

    it('goes back when the new value had a mistake', async () => {
      const box = await requestChange();
      await box.findByLabelText('Code');

      clickButton('Back', box);

      expect(box.getByLabelText(label)).toBeInTheDocument();
    });
  });

  describe('password', () => {
    const input = {
      'Current password': PASSWORD,
      'New password': 'green-field-77',
    };

    it('changes it, empties the fields and keeps this login', async () => {
      const onSave = jest.fn(() => [
        200,
        { accessToken: 'token-new', user: RAHIM },
      ]);
      const onName = jest.fn(() => [200, { user: RAHIM }]);
      await openProfile({
        'PUT /profile/password': onSave,
        'PATCH /profile': onName,
      });
      const box = section('Password');

      fill(input, box);
      clickButton('Change password', box);

      expect(
        await box.findByText(/All other devices are logged out/),
      ).toBeVisible();
      expect(box.getByLabelText('New password')).toHaveValue('');
      expect(onSave.mock.calls[0][0].body).toEqual({
        currentPassword: PASSWORD,
        newPassword: 'green-field-77',
      });
      // The next request uses the new token.
      clickButton('Save name');
      await screen.findByText('Your name is saved.');
      expect(onName.mock.calls[0][0].token).toBe('token-new');
      expect(countCalls('/auth/refresh')).toBe(1);
    });

    it('shows a wrong current password and stays logged in', async () => {
      await openProfile({
        'PUT /profile/password': () =>
          error(400, 'The current password is wrong.', {
            currentPassword: 'is wrong',
          }),
      });
      const box = section('Password');

      fill(input, box);
      clickButton('Change password', box);

      await box.findByRole('alert');
      expect(box.getByLabelText('Current password')).toBeInvalid();
      expect(screen.getByRole('button', { name: 'Log out' })).toBeVisible();
    });
  });

  it('is open for an unverified user, who may fix a wrong address', async () => {
    open('/verify-email', asUser({ ...RAHIM, isVerified: false }));
    await heading('Verify your email');

    screen.getByRole('link', { name: 'Change it in your profile' }).click();

    expect(await heading('Your profile')).toBeInTheDocument();
  });
});

describe('SMS page', () => {
  it('shows the messages with the time in Bangladesh', async () => {
    open('/sms', {
      ...asUser(session(RAHIM)[1].user),
      'GET /sms': () => [
        200,
        {
          messages: [
            {
              id: 5,
              phone: '01812345678',
              text: 'eTrainTicket: your code is 123456.',
              createdAt: '2026-12-14T20:30:00.000Z',
            },
          ],
        },
      ],
    });

    expect(await screen.findByText(/your code is 123456/)).toBeInTheDocument();
    // 20:30 in UTC is already the next day in Dhaka.
    expect(
      screen.getByText(/To 01812345678, 15 Dec 2026, 02:30/),
    ).toBeInTheDocument();
  });

  it('says when there are no messages', async () => {
    open('/sms', {
      ...asUser(RAHIM),
      'GET /sms': () => [200, { messages: [] }],
    });

    expect(
      await screen.findByText('No messages in the last 3 days.'),
    ).toBeInTheDocument();
  });

  it('says when they cannot be loaded', async () => {
    open('/sms', { ...asUser(RAHIM), 'GET /sms': () => error(500, 'Broken.') });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'could not be loaded',
    );
  });
});
