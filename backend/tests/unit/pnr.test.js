const { PNR_PATTERN, createPnr } = require('../../src/lib/pnr');

describe('createPnr (R19.3, BR-26)', () => {
  const pnrs = Array.from({ length: 2_000 }, createPnr);

  it('has 10 signs that nobody can mix up', () => {
    for (const pnr of pnrs) {
      expect(pnr).toMatch(PNR_PATTERN);
      expect(pnr).not.toMatch(/[01IO]/);
    }
  });

  it('is never the same', () => {
    expect(new Set(pnrs).size).toBe(pnrs.length);
  });

  it('uses all 32 signs on every place', () => {
    for (let place = 0; place < 10; place += 1) {
      expect(new Set(pnrs.map((pnr) => pnr[place])).size).toBe(32);
    }
  });
});
