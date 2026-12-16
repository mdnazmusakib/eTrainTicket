import { act, screen } from '@testing-library/react';

import { wait } from '../../../tests/clock';
import {
  asGuest,
  clickButton,
  error,
  heading,
  open,
} from '../../../tests/openApp';
import { goTo } from '../../lib/goTo';

jest.mock('../../lib/goTo', () => ({ goTo: jest.fn() }));

const realFetch = global.fetch;
const PAYMENT = {
  tranId: 'abc',
  status: 'PENDING',
  amountPaisa: 171_000,
  remainingMs: 540_000,
};

afterEach(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
  goTo.mockClear();
});

/** WHY a guest: the page of another company does not know our login. */
function openPage(change) {
  const backend = { payment: { ...PAYMENT, ...change }, actions: [] };
  open('/test-payment/abc', {
    ...asGuest,
    'GET /test-gateway/payments/abc': () => [200, { payment: backend.payment }],
    'POST /test-gateway/payments/abc': ({ body }) => {
      backend.actions.push(body.action);
      return (
        backend.answer?.() ?? [200, { returnUrl: '/bookings/9?payment=return' }]
      );
    },
  });
  return backend;
}

describe('TestPaymentPage', () => {
  it('says clearly that it is a test, and shows amount and time', async () => {
    openPage();

    expect(await heading('Test payment')).toBeInTheDocument();
    expect(screen.getByText(/TEST PAGE: no real money/)).toBeInTheDocument();
    expect(await screen.findByText('৳1,710')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('9:00');
    // Nobody may type a card number here.
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it.each([
    ['Pay ৳1,710', 'PAY'],
    ['Cancel and go back', 'CANCEL'],
    ['Let the payment fail', 'FAIL'],
    ['Pay, but the confirmation comes 2 minutes later', 'PAY_SLOWLY'],
  ])('"%s" sends %s, and goes back to the booking', async (name, action) => {
    const backend = openPage();
    await screen.findByText('৳1,710');

    clickButton(name);

    await act(async () => {});
    expect(backend.actions).toEqual([action]);
    expect(goTo).toHaveBeenCalledWith('/bookings/9?payment=return');
  });

  it('closes at 0:00', async () => {
    jest.useFakeTimers();
    const backend = openPage({ remainingMs: 2_000 });
    await screen.findByText('৳1,710');
    backend.payment = { ...PAYMENT, status: 'CANCELLED', remainingMs: 0 };

    await wait(2_500);

    expect(
      screen.getByText('This payment page is closed.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Back to your booking' }),
    ).toBeEnabled();
  });

  it('keeps the buttons when the server does not answer', async () => {
    const backend = openPage();
    await screen.findByText('৳1,710');
    backend.answer = () => error(500, 'Something went wrong.');

    clickButton('Pay ৳1,710');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong.',
    );
    expect(goTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Pay ৳1,710' })).toBeEnabled();
  });

  it('explains a payment that does not exist any more', async () => {
    open('/test-payment/abc', {
      ...asGuest,
      'GET /test-gateway/payments/abc': () => error(404, 'No such payment.'),
    });

    expect(
      await screen.findByText(/This payment does not exist any more/),
    ).toBeInTheDocument();
  });
});
