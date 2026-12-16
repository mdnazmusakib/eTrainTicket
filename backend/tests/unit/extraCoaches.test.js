const { buildCoaches } = require('../../src/domain/coachComposition');
const {
  buildExtraCoaches,
  listDates,
} = require('../../src/domain/extraCoaches');

const day = (text) => new Date(`${text}T00:00:00Z`);
const plan = (change) => ({
  id: 7,
  classCode: 'SHOVAN',
  coachCount: 2,
  ...change,
});

describe('buildExtraCoaches (R25.1)', () => {
  it('names them XTRA-KA, XTRA-KHA, behind the normal coaches', () => {
    const coaches = buildExtraCoaches(plan(), buildCoaches(false));

    expect(coaches).toEqual([
      {
        planId: 7,
        classCode: 'SHOVAN',
        code: 'XTRA-KA',
        position: 20,
        seatCount: 56,
      },
      {
        planId: 7,
        classCode: 'SHOVAN',
        code: 'XTRA-KHA',
        position: 21,
        seatCount: 56,
      },
    ]);
  });

  it('never uses a name or a place that another coach has', () => {
    const first = buildExtraCoaches(plan({ coachCount: 3 }), []);
    // The organizer has removed XTRA-KA, and the other two are still there.
    const rest = first.slice(1);

    const next = buildExtraCoaches(plan({ id: 8, classCode: 'AC_S' }), rest);

    expect(next.map(({ code }) => code)).toEqual(['XTRA-KA', 'XTRA-GHA']);
    const places = [...rest, ...next].map(({ position }) => position);
    expect(new Set(places).size).toBe(4);
    expect(next[0].seatCount).toBe(33);
  });
});

describe('listDates', () => {
  it('counts the first and the last day, also over a new year', () => {
    expect(listDates(day('2026-12-31'), day('2027-01-01'))).toEqual([
      day('2026-12-31'),
      day('2027-01-01'),
    ]);
    expect(listDates(day('2026-12-31'), day('2026-12-31'))).toHaveLength(1);
  });
});
