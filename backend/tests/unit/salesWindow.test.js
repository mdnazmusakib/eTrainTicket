const { getSalesPhase } = require('../../src/domain/salesWindow');

// Train 741 leaves Chattogram at 23:30 and Feni 82 minutes later, after midnight.
const TRIP = {
  departureAt: new Date('2026-12-20T17:30:00Z'),
  boardingAt: new Date('2026-12-20T18:52:00Z'),
};

const phaseAt = (time) => getSalesPhase(TRIP, new Date(time));

describe('getSalesPhase (R7.1, R7.6, BR-17)', () => {
  it.each([
    ['1 ms before the sales open', '2026-12-10T17:29:59.999Z', 'NOT_OPEN'],
    ['exactly 10 days before', '2026-12-10T17:30:00Z', 'QUOTA'],
    ['1 ms before the open pool', '2026-12-18T17:29:59.999Z', 'QUOTA'],
    ['exactly 48 hours before', '2026-12-18T17:30:00Z', 'OPEN'],
    ['after the origin, before Feni', '2026-12-20T18:00:00Z', 'OPEN'],
    ['1 ms more than 30 minutes before', '2026-12-20T18:21:59.999Z', 'OPEN'],
    ['exactly 30 minutes before Feni', '2026-12-20T18:22:00Z', 'CLOSED'],
    ['after the train has left Feni', '2026-12-20T19:00:00Z', 'CLOSED'],
  ])('%s: %s -> %s', (_, time, phase) => {
    expect(phaseAt(time)).toBe(phase);
  });
});
