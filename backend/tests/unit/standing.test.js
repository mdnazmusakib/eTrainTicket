const {
  chooseCoach,
  countFreePlaces,
  getStandingPhase,
} = require('../../src/domain/standing');

const at = (text) => new Date(`${text}+06:00`);

describe('standing tickets (R12, BR-21)', () => {
  describe('getStandingPhase', () => {
    /** Leaves its origin at 23:30, and the passenger's station after midnight. */
    const NIGHT = {
      departureAt: at('2026-12-20T23:30:00'),
      boardingAt: at('2026-12-21T01:30:00'),
      isCancelled: false,
    };

    it.each([
      // The day counts at the station of the passenger, so it starts on the 20th.
      ['NOT_OPEN', '2026-12-19T23:59:59'],
      ['OPEN', '2026-12-20T00:00:00'],
      ['OPEN', '2026-12-21T00:59:59'],
      ['CLOSED', '2026-12-21T01:00:00'],
    ])('online: %s at %s', (phase, now) => {
      expect(getStandingPhase(NIGHT, at(now))).toBe(phase);
    });

    it.each([
      ['NOT_OPEN', '2026-12-19T23:59:59'],
      ['OPEN', '2026-12-21T01:29:59'],
      ['CLOSED', '2026-12-21T01:30:00'],
    ])('at the counter: %s at %s', (phase, now) => {
      expect(getStandingPhase(NIGHT, at(now), 'COUNTER')).toBe(phase);
    });

    it('a cancelled train is never on sale', () => {
      const trip = { ...NIGHT, isCancelled: true };

      expect(getStandingPhase(trip, at('2026-12-20T12:00:00'))).toBe(
        'CANCELLED',
      );
    });
  });

  it('counts 5 places for each coach', () => {
    expect(
      countFreePlaces([
        { coachId: 1, used: 0 },
        { coachId: 2, used: 3 },
        { coachId: 3, used: 5 },
      ]),
    ).toBe(7);
  });

  it.each([
    ['the first of two empty coaches', [0, 0], 1],
    ['the one with the fewest people', [3, 1, 2], 2],
    ['the last free place', [5, 4], 2],
    ['none when all are full', [5, 5], null],
    ['none without coaches', [], null],
  ])('chooses %s', (name, used, coachId) => {
    expect(
      chooseCoach(
        used.map((one, index) => ({ coachId: index + 1, used: one })),
      ),
    ).toBe(coachId);
  });
});
