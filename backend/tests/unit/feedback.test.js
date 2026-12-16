const { getFeedbackPhase, toRating } = require('../../src/domain/feedback');
const { feedbackSchema } = require('../../src/validators/feedback.validator');

const DAY = 24 * 60 * 60 * 1000;
const ARRIVAL = new Date('2026-12-15T06:30:00Z');

describe('getFeedbackPhase (BR-27)', () => {
  const phaseAt = (ms, change) =>
    getFeedbackPhase(
      { status: 'CONFIRMED', arrivalAt: ARRIVAL, feedback: null, ...change },
      new Date(ARRIVAL.getTime() + ms),
    );

  it.each([
    ['1 ms before the arrival', -1, 'TOO_EARLY'],
    ['at the arrival', 0, 'OPEN'],
    ['1 ms before 30 days are over', 30 * DAY - 1, 'OPEN'],
    ['after exactly 30 days', 30 * DAY, 'CLOSED'],
  ])('%s', (_, ms, phase) => {
    expect(phaseAt(ms)).toBe(phase);
  });

  it('stays DONE after the 30 days', () => {
    expect(phaseAt(31 * DAY, { feedback: { stars: null } })).toBe('DONE');
  });

  it.each(['HELD', 'PENDING_PAYMENT', 'EXPIRED', 'CANCELLED'])(
    'is NONE for a booking that is %s',
    (status) => {
      expect(phaseAt(DAY, { status })).toBe('NONE');
    },
  );
});

describe('toRating (BR-27)', () => {
  it.each([
    ['5, 4, 4, 3', { starsSum: 16, ratingCount: 4 }, 4],
    ['one rating counts already', { starsSum: 3, ratingCount: 1 }, 3],
    ['4.333 goes down', { starsSum: 13, ratingCount: 3 }, 4.3],
    ['4.25 goes up', { starsSum: 17, ratingCount: 4 }, 4.3],
    ['4.666 goes up', { starsSum: 14, ratingCount: 3 }, 4.7],
  ])('%s', (_, total, average) => {
    expect(toRating(total)).toEqual({ average, count: total.ratingCount });
  });

  it('is null without ratings', () => {
    expect(toRating(undefined)).toBeNull();
  });
});

describe('feedbackSchema', () => {
  const read = (input) => {
    const { success, data, error } = feedbackSchema.safeParse(input);
    return success ? data : error.issues[0].message;
  };

  it('trims the texts, and leaves out empty ones', () => {
    expect(
      read({ stars: 4, review: '  Good,\nand on time ', complaint: '  ' }),
    ).toEqual({ stars: 4, review: 'Good,\nand on time', complaint: undefined });
  });

  it('needs no stars when there is a text', () => {
    expect(read({ complaint: 'No water' })).toEqual({ complaint: 'No water' });
  });

  it.each([0, 6, -1, 4.5, '4', null])('refuses the stars %p', (stars) => {
    expect(read({ stars, review: 'Good' })).toBe('must be 1 to 5 stars');
  });

  it.each([{}, { review: ' \n ' }, { review: '', complaint: '' }])(
    'refuses a feedback that says nothing: %j',
    (input) => {
      expect(read(input)).toBe('choose stars, or write something');
    },
  );

  it.each(['review', 'complaint'])('limits the %s', (field) => {
    expect(read({ [field]: 'ক'.repeat(1_000) })[field]).toHaveLength(1_000);
    expect(read({ [field]: 'ক'.repeat(1_001) })).toContain('at most 1000');
    expect(read({ [field]: 'a\0b' })).toBe('has a sign that is not allowed');
  });

  it('refuses unknown fields', () => {
    expect(feedbackSchema.safeParse({ stars: 5, trainId: 1 }).success).toBe(
      false,
    );
  });
});
