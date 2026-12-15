const { getWaitUntil } = require('../../src/domain/holdWait');

const MINUTE = 60_000;
/** 12:00 in Dhaka. */
const NOON = new Date('2026-12-14T06:00:00Z');

const at = (minutes) => new Date(NOON.getTime() + minutes * MINUTE);

/** A hold that nobody has paid for: from one minute to another one, after noon. */
const unpaid = (from, to = from + 8) => ({
  status: 'EXPIRED',
  createdAt: at(from),
  endedAt: at(to),
  payments: [],
});
const released = (from, to) => ({ ...unpaid(from, to), status: 'CANCELLED' });
const paid = (minute) => ({
  status: 'CONFIRMED',
  createdAt: at(minute - 2),
  endedAt: null,
  payments: [{ status: 'PAID', finishedAt: at(minute) }],
});

/** How many minutes the user waits after this moment. */
const waitAfter = (minute, bookings) =>
  (getWaitUntil(bookings) - at(minute)) / MINUTE;

describe('waiting time after unpaid holds (BR-32)', () => {
  it('is zero without an unpaid hold', () => {
    expect(getWaitUntil([])).toBeNull();
    expect(getWaitUntil([paid(0)])).toBeNull();
    // Still active.
    expect(getWaitUntil([{ ...unpaid(0), endedAt: null }])).toBeNull();
  });

  it('grows: 5, 10, 20, and then always 30 minutes', () => {
    const holds = [0, 20, 40, 70, 110, 150].map((start) => unpaid(start));

    const waits = holds.map((_, index) =>
      waitAfter([8, 28, 48, 78, 118, 158][index], holds.slice(0, index + 1)),
    );

    expect(waits).toEqual([5, 10, 20, 30, 30, 30]);
  });

  it('does not need the bookings in the right order', () => {
    expect(waitAfter(28, [unpaid(20), unpaid(0)])).toBe(10);
  });

  it('starts again after a paid ticket', () => {
    expect(getWaitUntil([unpaid(0), paid(20)])).toBeNull();
    expect(waitAfter(38, [unpaid(0), paid(20), unpaid(30)])).toBe(5);
  });

  it('starts again after 2 hours without an unpaid hold', () => {
    const second = { ...unpaid(8 + 120), endedAt: at(8 + 128) };
    const tooEarly = {
      ...second,
      createdAt: new Date(second.createdAt.getTime() - 1),
    };

    expect(waitAfter(136, [unpaid(0), second])).toBe(5);
    expect(waitAfter(136, [unpaid(0), tooEarly])).toBe(10);
  });

  it('does not count a release in the first 2 minutes', () => {
    const late = released(0, 2);

    expect(getWaitUntil([late])).toBeNull();
    late.endedAt = new Date(late.endedAt.getTime() + 1);
    expect(waitAfter(2, [late])).toBeCloseTo(5, 3);
  });

  it('allows such a release 3 times a day, also when an expired hold is between', () => {
    const three = [released(0, 1), released(10, 11), released(20, 21)];

    expect(getWaitUntil(three)).toBeNull();
    expect(waitAfter(31, [...three, released(30, 31)])).toBe(5);
    expect(waitAfter(41, [...three, unpaid(22, 30), released(40, 41)])).toBe(
      10,
    );
  });

  it('counts the releases of each day in Bangladesh alone', () => {
    // Midnight in Dhaka is 12 hours after noon.
    const beforeMidnight = [700, 710, 718].map((m) => released(m, m + 1));

    expect(getWaitUntil([...beforeMidnight, released(719, 720)])).toBeNull();
    expect(
      getWaitUntil([...beforeMidnight, released(718.5, 719.5)]),
    ).not.toBeNull();
  });

  it.each(['NOT_STARTED', 'REFUNDED'])(
    'does not count a hold with a payment that is %s',
    (status) => {
      const payments = [{ status: 'FAILED' }, { status, finishedAt: at(5) }];

      expect(getWaitUntil([{ ...unpaid(0), payments }])).toBeNull();
    },
  );

  it.each(['PENDING', 'FAILED', 'CANCELLED'])(
    'counts a hold with a payment that is %s',
    (status) => {
      expect(waitAfter(8, [{ ...unpaid(0), payments: [{ status }] }])).toBe(5);
    },
  );
});
