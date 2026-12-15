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

const seats = (code, farePaisa, freeSeats) => ({ code, farePaisa, freeSeats });

/** 07:00 to 12:30 in Bangladesh, without a berth. */
export const DAY_TRAIN = {
  id: 1,
  train: { number: 701, nameEn: 'Subarna Express', nameBn: 'সুবর্ণ এক্সপ্রেস' },
  departureAt: '2026-12-20T01:00:00.000Z',
  arrivalAt: '2026-12-20T06:30:00.000Z',
  classes: [seats('SNIGDHA', 85500, 110), seats('SHOVAN', 28500, 1)],
};

/** 23:30 to 05:10 on the next day. Nothing can be booked now. */
export const NIGHT_TRAIN = {
  id: 2,
  train: { number: 741, nameEn: 'Turna', nameBn: 'তূর্ণা' },
  departureAt: '2026-12-20T17:30:00.000Z',
  arrivalAt: '2026-12-20T23:10:00.000Z',
  classes: [seats('AC_B', 151300, 0), seats('SNIGDHA', 85500, 0)],
};

const layout = (seatCount, rows) => [
  200,
  { layout: { seatCount, aisleAfterColumn: 2, gapsAfterRows: [1], rows } },
];

export const travelRoutes = {
  'GET /coach-classes/SNIGDHA/layout': () =>
    layout(3, [
      ['3', '2', null],
      [null, null, '1'],
    ]),
  'GET /coach-classes/SHOVAN/layout': () => layout(2, [['1', null, '2']]),
  'GET /stations': () => [200, { stations: STATIONS }],
  'GET /coach-classes': () => [200, { coachClasses: COACH_CLASSES }],
  'GET /trips': () => [200, { trips: [DAY_TRAIN, NIGHT_TRAIN] }],
  'GET /recent-searches': () => [200, { searches: [] }],
  'POST /recent-searches': () => [204],
};
