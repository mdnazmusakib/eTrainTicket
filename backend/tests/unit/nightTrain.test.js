const {
  isNightTrain,
  runsAsNightTrain,
} = require('../../src/domain/nightTrain');
const { parseStopTime } = require('../../src/domain/stopTime');

/** Builds a two-stop train from timetable times, so each test reads like the timetable. */
function trainWith(departText, arriveText) {
  const depart = parseStopTime(departText);
  const arrive = parseStopTime(arriveText);

  return [
    {
      arriveDayOffset: null,
      departMin: depart.minutes,
      departDayOffset: depart.dayOffset,
    },
    {
      arriveDayOffset: arrive.dayOffset,
      departMin: null,
      departDayOffset: null,
    },
  ];
}

describe('isNightTrain (BR-16)', () => {
  it.each([
    ['19:59', '23:00', false],
    ['20:00', '23:00', true],
    ['23:59', '23:59', true],
    ['00:00', '04:00', true],
    ['04:59', '09:00', true],
    ['05:00', '09:00', false],
    ['12:00', '18:00', false],
  ])('departs %s, arrives %s -> %s', (depart, arrive, expected) => {
    expect(isNightTrain(trainWith(depart, arrive))).toBe(expected);
  });

  it('is a night train when a daytime departure arrives on the next day', () => {
    expect(isNightTrain(trainWith('16:00', '00:30+1'))).toBe(true);
  });

  it('is a night train when only a departure is on the next day', () => {
    const [origin, last] = trainWith('16:00', '23:57');
    const waitsAcrossMidnight = {
      arriveDayOffset: 0,
      departMin: 0,
      departDayOffset: 1,
    };

    expect(isNightTrain([origin, waitsAcrossMidnight, last])).toBe(true);
  });
});

describe('runsAsNightTrain (BR-16)', () => {
  it.each([
    [true, null, true],
    [false, null, false],
    [true, false, false],
    [false, true, true],
  ])(
    'computed %s, organizer %s -> %s',
    (isNightComputed, isNightOverride, expected) => {
      expect(runsAsNightTrain({ isNightComputed, isNightOverride })).toBe(
        expected,
      );
    },
  );
});
