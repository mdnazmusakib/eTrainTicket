/** Small answers of the travel API. The shape is the same as in the backend. */
export const STATIONS = [
  { code: 'CGP', nameEn: 'Chattogram', nameBn: 'চট্টগ্রাম' },
  { code: 'DAC', nameEn: 'Dhaka', nameBn: 'ঢাকা' },
  { code: 'FNN', nameEn: 'Feni', nameBn: 'ফেনী' },
];

const COACH_CLASSES = [
  { code: 'AC_B', displayName: 'AC Berth', description: 'A bed with AC.' },
  { code: 'SNIGDHA', displayName: 'Snigdha', description: 'A chair with AC.' },
  { code: 'SHOVAN', displayName: 'Shovan', description: 'A simple bench.' },
];

export const seats = (code, farePaisa, freeSeats, isExtra = false) => ({
  code,
  isExtra,
  farePaisa,
  freeSeats,
});

/** 07:00 to 12:30 in Bangladesh, without a berth. */
export const DAY_TRAIN = {
  id: 1,
  train: {
    number: 701,
    nameEn: 'Subarna Express',
    nameBn: 'সুবর্ণ এক্সপ্রেস',
    rating: { average: 4.3, count: 1280 },
  },
  departureAt: '2026-12-20T01:00:00.000Z',
  arrivalAt: '2026-12-20T06:30:00.000Z',
  classes: [seats('SNIGDHA', 85500, 110), seats('SHOVAN', 28500, 1)],
};

/** 23:30 to 05:10 on the next day. Nothing can be booked now. */
export const NIGHT_TRAIN = {
  id: 2,
  train: { number: 741, nameEn: 'Turna', nameBn: 'তূর্ণা', rating: null },
  departureAt: '2026-12-20T17:30:00.000Z',
  arrivalAt: '2026-12-20T23:10:00.000Z',
  classes: [seats('AC_B', 151300, 0), seats('SNIGDHA', 85500, 0)],
};

export const travelRoutes = {
  'GET /stations': () => [200, { stations: STATIONS }],
  'GET /coach-classes': () => [200, { coachClasses: COACH_CLASSES }],
  'GET /trips': () => [200, { trips: [DAY_TRAIN, NIGHT_TRAIN] }],
  'GET /recent-searches': () => [200, { searches: [] }],
  'POST /recent-searches': () => [204],
};

/** Two rows with three seats, like a very small coach. */
const LAYOUT = {
  aisleAfterColumn: 1,
  gapsAfterRows: [],
  rows: [
    [1, 2, 3],
    [4, 5, null],
  ].map((row) =>
    row.map(
      (seatNumber) => seatNumber && { seatNumber, place: `${seatNumber}` },
    ),
  ),
};

const coach = (id, code, seatCount, takenSeats) => ({
  id,
  code,
  seatCount,
  freeSeats: seatCount - Object.keys(takenSeats).length,
  takenSeats,
});

/**
 * The answer of GET /trips/1/seat-map.
 *
 * @param {string} classCode
 * @param {Record<number, string>} taken - Seats of the coach NEO, for example { 1: 'BOOKED' }.
 */
export function createSeatMap(classCode, taken = {}) {
  const { train, departureAt, arrivalAt } = DAY_TRAIN;
  const full = {
    1: 'BOOKED',
    2: 'BOOKED',
    3: 'BOOKED',
    4: 'BOOKED',
    5: 'BOOKED',
  };

  return {
    train,
    departureAt,
    arrivalAt,
    phase: 'OPEN',
    isRefundable: true,
    ticketsLeftToday: 4,
    classes: [seats('SNIGDHA', 85500, 5), seats('SHOVAN', 28500, 5)],
    layout: LAYOUT,
    coaches:
      classCode === 'SNIGDHA'
        ? [
            coach(11, 'JA', 5, full),
            coach(12, 'NEO', 5, taken),
            coach(13, 'TA', 5, { 3: 'BOOKED', 4: 'BOOKED', 5: 'BOOKED' }),
          ]
        : [coach(21, 'KA', 5, {})],
  };
}
