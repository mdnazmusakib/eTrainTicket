const { formatStopTime, parseStopTime } = require('../../src/domain/stopTime');

describe('parseStopTime', () => {
  it.each([
    ['00:00', 0, 0],
    ['07:00', 420, 0],
    ['23:59', 1439, 0],
    ['00:00+1', 0, 1],
    ['00:28+1', 28, 1],
  ])('reads %s as minute %i, day offset %i', (text, minutes, dayOffset) => {
    expect(parseStopTime(text)).toEqual({ minutes, dayOffset });
  });

  it.each([
    '',
    '7:00',
    '24:00',
    '12:60',
    '12:30+2',
    ' 12:30',
    '12:30 ',
    'noon',
  ])('refuses "%s"', (text) => {
    expect(() => parseStopTime(text)).toThrow('Invalid stop time');
  });
});

describe('formatStopTime', () => {
  it.each(['00:00', '07:05', '23:59', '00:00+1', '00:28+1'])(
    'writes %s the same way as the timetable',
    (text) => {
      const { minutes, dayOffset } = parseStopTime(text);

      expect(formatStopTime(minutes, dayOffset)).toBe(text);
    },
  );

  it('has no time for the arrival at the origin', () => {
    expect(formatStopTime(null, null)).toBeNull();
  });
});
