const { BookingStatus } = require('@prisma/client');

const {
  assertCanMove,
  isHold,
  keepsSeats,
} = require('../../src/domain/bookingStateMachine');

const STATUSES = Object.keys(BookingStatus);

// Copied from R5.2 by hand, not from the code.
const ALLOWED = [
  'HELD > PENDING_PAYMENT',
  'HELD > EXPIRED',
  'HELD > CANCELLED',
  'PENDING_PAYMENT > CONFIRMED',
  'PENDING_PAYMENT > HELD',
  'PENDING_PAYMENT > EXPIRED',
  'PENDING_PAYMENT > CANCELLED',
  'EXPIRED > CONFIRMED',
  'CONFIRMED > CANCELLED',
];

const isAllowed = (from, to) => {
  try {
    assertCanMove(from, to);
    return true;
  } catch {
    return false;
  }
};

describe('booking states (R5.1, R5.2)', () => {
  it('allows exactly the 9 changes of R5.2, out of all 25', () => {
    const found = STATUSES.flatMap((from) =>
      STATUSES.filter((to) => isAllowed(from, to)).map(
        (to) => `${from} > ${to}`,
      ),
    );

    expect(found.sort()).toEqual([...ALLOWED].sort());
  });

  it('knows which bookings keep their seats, and which ones end by themselves', () => {
    expect(STATUSES.filter(keepsSeats)).toEqual([
      'HELD',
      'PENDING_PAYMENT',
      'CONFIRMED',
    ]);
    expect(STATUSES.filter(isHold)).toEqual(['HELD', 'PENDING_PAYMENT']);
  });
});
