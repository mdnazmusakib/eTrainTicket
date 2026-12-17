import { fireEvent, screen, within } from '@testing-library/react';

import { BOOKING, PAID, PNR } from '../../../tests/bookingData';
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
import { cleanPnr, isPnr } from '../../lib/pnr';

// The picture of the code cannot be read here, so we check its text.
jest.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value, title }) => (
    <img alt={title} data-value={value} src="data:," />
  ),
}));

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

const TICKET = {
  train: PAID.trip.train,
  class: 'SNIGDHA',
  from: 'CGP',
  to: 'DAC',
  departureAt: PAID.departureAt,
  arrivalAt: PAID.arrivalAt,
  seats: PAID.seats.map(({ label }) => ({ type: 'SEAT', label })),
  passenger: PAID.passenger,
};

/** Without the header, which also has the name of the user. */
const inPage = () => within(screen.getByRole('main'));

describe('TicketPage', () => {
  const openTicket = (booking, url = '/bookings/9/ticket') =>
    open(url, {
      ...asUser(RAHIM),
      'GET /bookings/9': () =>
        booking ? [200, { booking }] : error(404, 'There is no such booking.'),
    });

  it('shows everything that the staff needs, and only a part of the NID', async () => {
    openTicket(PAID);

    expect(await heading('Subarna Express (701)')).toBeInTheDocument();
    for (const text of [
      PNR,
      'Rahim Uddin',
      '******7890',
      'Chattogram',
      'Dhaka',
      'Sun, 20 Dec 2026',
      'Snigdha',
      'JA-55',
      'NEO-55',
      '৳1,710',
    ]) {
      expect(inPage().getByText(text)).toBeInTheDocument();
    }
    expect(document.title).toBe('Ticket, Subarna Express (701) - eTrainTicket');
  });

  it('has a QR code with the full address of the check page', async () => {
    openTicket(PAID);

    expect(await screen.findByRole('img', { name: /QR code/ })).toHaveAttribute(
      'data-value',
      `${window.location.origin}/verify-ticket?pnr=${PNR}`,
    );
  });

  it('prints', async () => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => {});
    openTicket(PAID);
    await heading('Subarna Express (701)');

    clickButton('Print or save as PDF');

    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it.each([
    ['an unpaid booking', BOOKING, undefined, 'This booking has no ticket'],
    ['a booking of another user', null, undefined, 'This link does not work'],
    [
      'a changed address',
      PAID,
      '/bookings/abc/ticket',
      'This link is not complete',
    ],
  ])('shows no ticket for %s', async (_, booking, url, title) => {
    openTicket(booking, url);

    expect(await heading(title)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull();
  });
});

describe('VerifyTicketPage (R19)', () => {
  /** Opens the page. The server gives this answer for every PNR. */
  function openCheck(answer, url = `/verify-ticket?pnr=${PNR}`, routes) {
    const backend = { answer };
    open(url, {
      ...asUser(RAHIM),
      [`GET /tickets/${PNR}`]: () => backend.answer,
      ...routes,
    });
    return backend;
  }
  const VALID = [200, { result: 'VALID', ticket: TICKET }];
  const FAKE = [200, { result: 'FAKE', ticket: null }];

  it('checks by itself after a scan of the QR code', async () => {
    openCheck(VALID);

    expect(await heading('This ticket is real')).toBeInTheDocument();
    expect(screen.getByLabelText('PNR')).toHaveValue(PNR);
    expect(await heading('Subarna Express (701)')).toBeInTheDocument();
    for (const text of [
      'Chattogram',
      'Sun, 20 Dec 2026',
      'Snigdha',
      'JA-55',
      'Rahim Uddin',
      '******7890',
      '*******5678',
    ]) {
      expect(inPage().getByText(text)).toBeInTheDocument();
    }
  });

  it.each([
    ['FAKE', 'This ticket is fake'],
    ['CANCELLED', 'This ticket was cancelled'],
    ['REFUNDED', 'This ticket was cancelled and refunded'],
  ])('%s: says it, and shows no details', async (result, title) => {
    openCheck([200, { result, ticket: null }]);

    expect(await heading(title)).toBeInTheDocument();
    expect(screen.queryByText('Passenger')).toBeNull();
    expect(screen.queryByText('This ticket is real')).toBeNull();
  });

  it('says when the journey is over', async () => {
    openCheck([200, { result: 'JOURNEY_OVER', ticket: TICKET }]);

    expect(
      await heading('This ticket is real, but the journey is over'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Passenger')).toBeInTheDocument();
  });

  it('checks a typed PNR, also with small letters and spaces', async () => {
    openCheck(FAKE, '/verify-ticket');
    await heading('Verify ticket');
    expect(countCalls(`/tickets/${PNR}`)).toBe(0);

    fill({ PNR: ' k7m2x-w9qtb ' });
    clickButton('Verify ticket');

    expect(await heading('This ticket is fake')).toBeInTheDocument();
    expect(screen.getByLabelText('PNR')).toHaveValue(PNR);
  });

  it.each(['', '123', 'K7M2XW9QT0'])(
    'asks the server nothing for "%s"',
    async (typed) => {
      openCheck(VALID, '/verify-ticket');
      await heading('Verify ticket');

      fill({ PNR: typed });
      fireEvent.submit(screen.getByLabelText('PNR').closest('form'));

      expect(
        screen.getByText(/A PNR has 10 letters and numbers/),
      ).toBeInTheDocument();
      expect(countCalls(`/tickets/${typed}`)).toBe(0);
    },
  );

  it('never shows "real" for a wrong PNR that is typed after a real one', async () => {
    openCheck(VALID);
    await heading('This ticket is real');

    fill({ PNR: '123' });
    clickButton('Verify ticket');

    expect(screen.queryByText('This ticket is real')).toBeNull();
  });

  it('asks again for the same PNR', async () => {
    const backend = openCheck(VALID);
    await heading('This ticket is real');
    backend.answer = [200, { result: 'CANCELLED', ticket: null }];

    clickButton('Verify ticket');

    expect(await heading('This ticket was cancelled')).toBeInTheDocument();
  });

  it('shows no old "real" when the next check fails', async () => {
    const backend = openCheck(VALID);
    await heading('This ticket is real');
    backend.answer = error(429, 'Too many requests.');

    clickButton('Verify ticket');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many requests.',
    );
    expect(screen.queryByText('This ticket is real')).toBeNull();
  });

  it('sends a guest to the login, and then back to the same check (R19.2)', async () => {
    openCheck(VALID, undefined, {
      ...asGuest,
      'POST /auth/login': () => session(RAHIM),
    });
    expect(await heading('Log in')).toBeInTheDocument();
    expect(countCalls(`/tickets/${PNR}`)).toBe(0);

    fill({ 'Mobile number': RAHIM.phone, Password: PASSWORD });
    clickButton('Log in');

    expect(await heading('This ticket is real')).toBeInTheDocument();
  });
});

describe('the PNR', () => {
  it('is clean after typing', () => {
    expect(cleanPnr(' k7m2x-w9qtb\n')).toBe(PNR);
  });

  it('never has 0, 1, I or O, and always 10 signs', () => {
    expect(isPnr(PNR)).toBe(true);
    for (const wrong of [
      'K7M2XW9QT',
      'K7M2XW9QTBB',
      'K7M2XW9QT0',
      'I7M2XW9QTB',
    ]) {
      expect(isPnr(wrong)).toBe(false);
    }
  });
});
