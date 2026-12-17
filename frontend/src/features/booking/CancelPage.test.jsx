import { screen, within } from '@testing-library/react';

import { PAID, createRefund } from '../../../tests/bookingData';
import { countCalls } from '../../../tests/fakeBackend';
import {
  RAHIM,
  asGuest,
  asUser,
  clickButton,
  error,
  fill,
  heading,
  open,
} from '../../../tests/openApp';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

const CANCELLED = {
  ...PAID,
  status: 'CANCELLED',
  cancellation: null,
  feedback: { phase: 'NONE', stars: null },
  refunds: [
    createRefund({
      reason: 'CANCELLED_BY_USER',
      amountPaisa: 150_300,
      deductionPaisa: 16_700,
    }),
  ],
};

/** Opens the page. Change "booking" of the result to change the server. */
function openCancel(change, routes) {
  const backend = { booking: { ...PAID, ...change }, sent: [] };
  open('/bookings/9/cancel', {
    ...asUser(RAHIM),
    'GET /bookings/9': () => [200, { booking: backend.booking }],
    'POST /bookings/9/cancel/code': () => [204],
    'POST /bookings/9/cancel': ({ body }) => {
      backend.sent.push(body);
      backend.booking = CANCELLED;
      return [200, { booking: CANCELLED }];
    },
    ...routes,
  });
  return backend;
}
const getAmount = (name) => screen.getByText(name).nextSibling;
/** Asks for the code, and types it. */
async function typeCode(code = '123456') {
  await heading('Cancel ticket');
  clickButton('Send code');
  await screen.findByText(/We have sent a code to your phone/);
  fill({ Code: code });
  clickButton('Cancel my ticket');
}

describe('CancelPage (R21.4, R22)', () => {
  it('shows first what goes back, and why', async () => {
    openCancel();

    expect(await heading('Cancel ticket')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Subarna Express (701), Chattogram to Dhaka, Sun, 20 Dec 2026',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/JA-55, NEO-55/)).toHaveTextContent(
      'All seats are cancelled together.',
    );
    expect(getAmount('You paid')).toHaveTextContent('৳1,710');
    expect(getAmount('Deduction (10%)')).toHaveTextContent('−৳167');
    expect(getAmount('Service charge, not refundable')).toHaveTextContent(
      '−৳40',
    );
    expect(getAmount('You get back')).toHaveTextContent('৳1,503');
    expect(
      screen.getByText(/This amount is right until 18 Dec 2026, 07:00/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/departure from Chattogram at 20 Dec 2026, 07:00/),
    ).toBeInTheDocument();
  });

  it('marks the rule that counts now', async () => {
    openCancel({ cancellation: { ...PAID.cancellation, percent: 25 } });

    const table = within(await screen.findByRole('table'));

    expect(
      table.getByRole('row', { name: '24 to 48 hours (now) 25%' }),
    ).toBeInTheDocument();
    expect(table.getAllByText(/\(now\)/)).toHaveLength(1);
  });

  it('cancels only after the code, and shows the refund', async () => {
    const backend = openCancel();
    await heading('Cancel ticket');
    expect(
      screen.queryByRole('button', { name: 'Cancel my ticket' }),
    ).toBeNull();

    await typeCode();

    expect(
      await heading('Your refund is on its way: ৳1,503'),
    ).toBeInTheDocument();
    expect(await heading('Cancelled')).toBeInTheDocument();
    expect(
      screen.getByText(/We kept ৳167 and the service charge/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/full amount/)).toBeNull();
    // The amount on the page goes along, so the server can compare it.
    expect(backend.sent).toEqual([{ code: '123456', refundPaisa: 150_300 }]);
  });

  it('says when the money has arrived', async () => {
    open('/bookings/9', {
      ...asUser(RAHIM),
      'GET /bookings/9': () => [
        200,
        {
          booking: {
            ...CANCELLED,
            refunds: [
              {
                ...CANCELLED.refunds[0],
                status: 'PAID',
                paidAt: '2026-12-14T06:10:00.000Z',
              },
            ],
          },
        },
      ],
    });

    expect(await heading('Your refund is paid: ৳1,503')).toBeInTheDocument();
    expect(
      screen.getByText(/^Paid back on 14 Dec 2026, 12:10/),
    ).toBeInTheDocument();
  });

  it('shows the new amount when it has changed, and asks again', async () => {
    let isOld = true;
    const sent = [];
    const backend = openCancel(undefined, {
      'POST /bookings/9/cancel': ({ body }) => {
        sent.push(body.refundPaisa);
        if (isOld) {
          isOld = false;
          backend.booking = {
            ...PAID,
            cancellation: {
              ...PAID.cancellation,
              percent: 25,
              deductionPaisa: 41_750,
              refundPaisa: 125_250,
            },
          };
          return error(409, 'The refund has changed.');
        }
        backend.booking = CANCELLED;
        return [200, { booking: CANCELLED }];
      },
    });

    await typeCode();

    expect(await screen.findByText('Deduction (25%)')).toBeInTheDocument();
    expect(getAmount('You get back')).toHaveTextContent('৳1,252.50');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The refund has changed.',
    );
    // The code is still in the field.
    clickButton('Cancel my ticket');
    expect(await heading('Cancelled')).toBeInTheDocument();
    expect(sent).toEqual([150_300, 125_250]);
  });

  it('stays here after a wrong code', async () => {
    openCancel(undefined, {
      'POST /bookings/9/cancel': () =>
        error(400, 'This code is wrong or too old.'),
    });

    await typeCode('000000');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This code is wrong or too old.',
    );
    expect(await heading('Cancel ticket')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Send a new code' }),
    ).toBeEnabled();
  });

  it('says when no code can be sent', async () => {
    openCancel(undefined, {
      'POST /bookings/9/cancel/code': () => error(429, 'Too many codes.'),
    });
    await heading('Cancel ticket');

    clickButton('Send code');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many codes.',
    );
    expect(screen.queryByLabelText('Code')).toBeNull();
  });

  it('has a way back without a change', async () => {
    openCancel();
    await heading('Cancel ticket');

    expect(
      screen.getByRole('link', { name: 'Keep my ticket' }),
    ).toHaveAttribute('href', '/bookings');
    expect(countCalls('/bookings/9/cancel/code')).toBe(0);
  });

  it.each([
    ['TOO_LATE', 'It is too late to cancel'],
    ['NO_REFUNDS', 'This ticket cannot be cancelled'],
  ])('has no form when it is not possible: %s', async (phase, title) => {
    openCancel({ cancellation: { phase } });

    expect(await heading(title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send code' })).toBeNull();
  });

  it('has no form for a cancelled ticket', async () => {
    openCancel(CANCELLED);

    expect(await heading('There is nothing to cancel')).toBeInTheDocument();
  });

  it('needs a real booking of this user', async () => {
    openCancel(undefined, {
      'GET /bookings/9': () => error(404, 'There is no such booking.'),
    });

    expect(await heading('This link does not work')).toBeInTheDocument();
  });

  it('does not ask the server for an address that is no number', async () => {
    open('/bookings/abc/cancel', asUser(RAHIM));

    expect(await heading('This link is not complete')).toBeInTheDocument();
  });

  it('needs a login', async () => {
    open('/bookings/9/cancel', asGuest);

    expect(await heading('Log in')).toBeInTheDocument();
  });
});
