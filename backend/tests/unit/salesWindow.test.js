const { getSalesPhase } = require('../../src/domain/salesWindow');

// Train 741 leaves Chattogram at 23:30 and Feni 82 minutes later, after midnight.
const TRIP = {
  departureAt: new Date('2026-12-20T17:30:00Z'),
  boardingAt: new Date('2026-12-20T18:52:00Z'),
};

const phaseAt = (time) => getSalesPhase(TRIP, new Date(time));

describe('getSalesPhase (R7.1, R7.6, BR-17)', () => {
  it.each([
    // At Feni the journey is on 21 December, so the sale opens on the 11th.
    ['1 ms before the sale day', '2026-12-10T17:59:59.999Z', 'NOT_OPEN'],
    ['at 00:00 of the sale day', '2026-12-10T18:00:00Z', 'QUOTA'],
    ['1 ms before the open pool', '2026-12-18T17:29:59.999Z', 'QUOTA'],
    ['exactly 48 hours before', '2026-12-18T17:30:00Z', 'OPEN'],
    ['after the origin, before Feni', '2026-12-20T18:00:00Z', 'OPEN'],
    ['1 ms more than 30 minutes before', '2026-12-20T18:21:59.999Z', 'OPEN'],
    ['exactly 30 minutes before Feni', '2026-12-20T18:22:00Z', 'CLOSED'],
    ['after the train has left Feni', '2026-12-20T19:00:00Z', 'CLOSED'],
  ])('%s: %s -> %s', (_, time, phase) => {
    expect(phaseAt(time)).toBe(phase);
  });

  it('opens the first and the last train of a day together', () => {
    const openedAt = new Date('2026-12-10T18:00:00Z');
    const phases = ['2026-12-20T18:00:00Z', '2026-12-21T17:59:00Z'].map(
      (time) => {
        const departureAt = new Date(time);

        return getSalesPhase(
          { departureAt, boardingAt: departureAt },
          openedAt,
        );
      },
    );

    expect(phases).toEqual(['QUOTA', 'QUOTA']);
  });
});
