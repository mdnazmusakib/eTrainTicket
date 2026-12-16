import { fireEvent, screen, within } from '@testing-library/react';

import { PAID, PNR, createList } from '../../../tests/bookingData';
import { countCalls } from '../../../tests/fakeBackend';
import {
  PASSWORD,
  RAHIM,
  asGuest,
  asUser,
  clickButton,
  clickLink,
  error,
  fill,
  heading,
  open,
  session,
} from '../../../tests/openApp';

const realFetch = global.fetch;

afterEach(() => {
  jest.restoreAllMocks();
  global.fetch = realFetch;
});

const withFeedback = (phase, stars = null) => ({
  ...PAID,
  feedback: { phase, stars },
});
const main = () => within(screen.getByRole('main'));

describe('FeedbackPage (R11.3)', () => {
  const FORM = 'How was your journey?';

  /** Opens the form. "sent" gets what the page sends. */
  async function openForm(answer) {
    const sent = [];
    open('/bookings/9/feedback', {
      ...asUser(RAHIM),
      'GET /bookings/9': () => [200, { booking: withFeedback('OPEN') }],
      'POST /bookings/9/feedback': ({ body, token }) => {
        sent.push({ body, token });
        return (
          answer ?? [201, { booking: withFeedback('DONE', body.stars ?? null) }]
        );
      },
    });
    await heading(FORM);
    return sent;
  }

  it('sends the stars and the texts, and says thank you', async () => {
    const sent = await openForm();
    expect(
      screen.getByText(
        'Subarna Express (701), Chattogram to Dhaka, Sun, 20 Dec 2026',
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: '4 stars: Good' }));
    expect(screen.getByText('4 stars: Good', { selector: 'p' })).toBeVisible();
    fill({
      'Review (not required)': 'On time',
      'Complaint (not required)': 'No water',
    });
    clickButton('Send feedback');

    const thanks = await heading('Thank you for your feedback');
    expect(thanks).toHaveFocus();
    expect(screen.getByText(/You gave 4 stars\./)).toBeInTheDocument();
    expect(sent).toEqual([
      {
        body: { stars: 4, review: 'On time', complaint: 'No water' },
        token: 'token-1',
      },
    ]);
    expect(screen.queryByRole('button', { name: 'Send feedback' })).toBeNull();
  });

  it('can send a complaint without stars', async () => {
    const sent = await openForm();

    fill({ 'Complaint (not required)': 'No water' });
    clickButton('Send feedback');

    await heading('Thank you for your feedback');
    expect(screen.getByText(/We have saved what you wrote/)).toBeVisible();
    expect(sent[0].body).toEqual({ review: '', complaint: 'No water' });
  });

  it('warns that it is final, and who can read it', async () => {
    await openForm();

    expect(screen.getByText(/you cannot change it later/)).toBeVisible();
    expect(screen.getAllByText(/Only our team can read it/)).toHaveLength(2);
    expect(screen.getByLabelText('Review (not required)').maxLength).toBe(1000);
  });

  it('keeps the text when the backend refuses it', async () => {
    await openForm(
      error(400, 'Some fields are not correct.', {
        stars: 'choose stars, or write something',
      }),
    );
    fill({ 'Review (not required)': ' ' });

    clickButton('Send feedback');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Some fields are not correct.',
    );
    expect(
      screen.getByRole('group', { name: 'Your rating' }),
    ).toHaveAccessibleDescription('choose stars, or write something');
    expect(screen.getByLabelText('Review (not required)')).toHaveValue(' ');
  });

  it('brings a guest from the email to the login, and then back', async () => {
    open('/bookings/9/feedback', {
      ...asGuest,
      'POST /auth/login': () => session(RAHIM),
      'GET /bookings/9': () => [200, { booking: withFeedback('OPEN') }],
    });
    await heading('Log in');
    expect(countCalls('/bookings/9')).toBe(0);

    fill({ 'Mobile number': RAHIM.phone, Password: PASSWORD });
    clickButton('Log in');

    expect(await heading(FORM)).toBeInTheDocument();
  });

  it.each([
    ['NONE', 'There is nothing to rate'],
    ['TOO_EARLY', 'Your journey is not over yet'],
    ['CLOSED', 'It is too late to rate this journey'],
    ['DONE', 'Thank you for your feedback'],
  ])('shows no form in the phase %s', async (phase, title) => {
    open('/bookings/9/feedback', {
      ...asUser(RAHIM),
      'GET /bookings/9': () => [200, { booking: withFeedback(phase) }],
    });

    expect(await heading(title)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('explains a link to the booking of somebody else', async () => {
    open('/bookings/9/feedback', {
      ...asUser(RAHIM),
      'GET /bookings/9': () => error(404, 'There is no such booking.'),
    });

    expect(await heading('This link does not work')).toBeInTheDocument();
  });
});

describe('the rating in "My bookings" (R11.3)', () => {
  it.each([
    ['OPEN', null, 'Rate this journey'],
    ['DONE', 1, 'You gave this journey 1 star.'],
    ['DONE', null, 'You have sent feedback.'],
    ['TOO_EARLY', null, null],
    ['CLOSED', null, /^Feedback is closed\./],
  ])('phase %s with the stars %s', async (phase, stars, text) => {
    open('/bookings', {
      ...asUser(RAHIM),
      'GET /bookings': () => [
        200,
        createList({ past: [withFeedback(phase, stars)] }),
      ],
    });
    await screen.findByText(PNR);

    const link = screen.queryByRole('link', { name: 'Rate this journey' });
    const complaint = screen.queryByRole('link', { name: 'Make a complaint' });
    if (phase === 'OPEN') {
      expect(link).toHaveAttribute('href', '/bookings/9/feedback');
      expect(complaint).toHaveAttribute(
        'href',
        '/bookings/9/feedback#complaint',
      );
    } else {
      expect(link).toBeNull();
      expect(complaint).toBeNull();
    }
    if (text) {
      expect(screen.getByText(text)).toBeInTheDocument();
    } else {
      expect(screen.queryByText(/feedback/i)).toBeNull();
    }
  });

  it('opens the form with the complaint first, and sends it', async () => {
    const sent = [];
    open('/bookings', {
      ...asUser(RAHIM),
      'GET /bookings': () => [
        200,
        createList({ past: [withFeedback('OPEN')] }),
      ],
      'GET /bookings/9': () => [200, { booking: withFeedback('OPEN') }],
      'POST /bookings/9/feedback': ({ body }) => {
        sent.push(body);
        return [201, { booking: withFeedback('DONE') }];
      },
    });
    await screen.findByText(PNR);

    clickLink('Make a complaint');

    expect(await heading('Make a complaint')).toHaveFocus();
    const labels = screen.getAllByRole('textbox').map(({ name }) => name);
    expect(labels).toEqual(['complaint', 'review']);
    const complaint = screen.getByLabelText('Complaint (not required)');
    // 4 = "the stars come after this field"
    expect(
      complaint.compareDocumentPosition(screen.getAllByRole('radio')[0]),
    ).toBe(4);
    fill({ 'Complaint (not required)': 'No water' });
    clickButton('Send feedback');
    await heading('Thank you for your feedback');
    expect(sent).toEqual([{ review: '', complaint: 'No water' }]);
  });
});

describe('the stars before the purchase (R11.5)', () => {
  it('are on the search results', async () => {
    // The page sells no tickets for a day that is over.
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-14T06:00:00Z'));
    open('/search?from=CGP&to=DAC&date=2026-12-20&class=SNIGDHA', {
      ...asUser(RAHIM),
    });
    const rowOf = async (name) =>
      within((await heading(name)).closest('li')).getByText(/rating/)
        .textContent;

    expect(await rowOf('Subarna Express (701)')).toBe(
      '4.3 out of 5 · 1,280 ratings',
    );
    expect(await rowOf('Turna (741)')).toBe('No ratings yet');
  });
});

describe('the list of the admin (R11.3)', () => {
  const ADMIN = { ...RAHIM, id: 9, name: 'Demo Admin', role: 'ADMIN' };
  const row = (id, change) => ({
    id,
    stars: 5,
    review: null,
    complaint: null,
    createdAt: '2026-12-20T08:00:00.000Z',
    train: { number: 701, nameEn: 'Subarna Express', nameBn: 'সুবর্ণ' },
    from: 'Chattogram',
    to: 'Dhaka',
    departureAt: '2026-12-20T01:00:00.000Z',
    pnr: PNR,
    passengerName: 'Karim Ahmed',
    ...change,
  });
  const LIST = 'GET /admin/feedback';
  const answer = (feedback, hasMore = false) => [200, { feedback, hasMore }];
  const openList = (routes, url = '/admin/feedback') =>
    open(url, { ...asUser(ADMIN), ...routes });

  it('shows what passengers have said, as text and not as HTML', async () => {
    open('/', {
      ...asUser(ADMIN),
      [LIST]: () =>
        answer([
          row(2, { stars: null, complaint: '<b>No water</b>' }),
          row(1, { stars: 1, review: 'Nice staff' }),
        ]),
    });
    await screen.findByText(ADMIN.name);
    clickLink('Passenger feedback');
    await heading('Passenger feedback');

    const [first, second] = await main().findAllByRole('listitem');

    expect(first).toHaveTextContent('Complaint: <b>No water</b>');
    expect(first).toHaveTextContent('No stars');
    expect(first).toHaveTextContent(
      `Karim Ahmed, PNR ${PNR}, sent on Sun, 20 Dec 2026`,
    );
    expect(second).toHaveTextContent('1 star');
    expect(second).toHaveTextContent('Review: Nice staff');
    expect(second).not.toHaveTextContent('Complaint');
  });

  it('filters, and starts with the filter of the URL', async () => {
    const queries = [];
    openList(
      {
        [LIST]: ({ query }) => {
          queries.push(query);
          return answer([]);
        },
      },
      '/admin/feedback?train=741',
    );
    expect(await screen.findByText('No feedback found.')).toBeVisible();
    expect(screen.getByLabelText('Train number (not required)')).toHaveValue(
      '741',
    );

    fireEvent.click(screen.getByLabelText('Only with a complaint'));
    fill({ 'Train number (not required)': '701' });
    clickButton('Show');
    await screen.findByText('No feedback found.');
    fill({ 'Train number (not required)': '' });
    clickButton('Show');
    await screen.findByText('No feedback found.');

    expect(queries).toEqual([
      { train: '741' },
      { train: '701', complaints: 'true' },
      { complaints: 'true' },
    ]);
    expect(screen.getByLabelText('Only with a complaint')).toBeChecked();
  });

  it('shows more below, with the same filter', async () => {
    const onList = jest.fn(({ query }) =>
      query.after ? answer([row(3)]) : answer([row(5), row(4)], true),
    );
    openList({ [LIST]: onList }, '/admin/feedback?complaints=true');
    expect(await main().findAllByRole('listitem')).toHaveLength(2);

    clickButton('Show more');
    await screen.findByText('Loading...');
    const rows = await main().findAllByRole('listitem');
    // The old rows stay while the new ones load.
    expect(rows.length).toBeGreaterThanOrEqual(2);
    await screen.findAllByRole('list');

    expect(onList.mock.calls.at(-1)[0].query).toEqual({
      complaints: 'true',
      after: '4',
    });
    expect(await main().findAllByRole('listitem')).toHaveLength(3);
    expect(main().getAllByRole('list')[1]).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it.each(['USER', 'TTE', 'ORGANIZER', 'COUNTER_STAFF'])(
    'is closed for %s',
    async (role) => {
      openList(asUser({ ...RAHIM, role }));

      expect(await heading('No access')).toBeInTheDocument();
      expect(countCalls('/admin/feedback')).toBe(0);
    },
  );
});
