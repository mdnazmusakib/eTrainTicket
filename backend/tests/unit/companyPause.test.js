const { createCompanyPause } = require('../../src/lib/companyPause');

const MINUTE = 60_000;

describe('pause for a payment company that is down (BR-50)', () => {
  let time;
  let pause;

  beforeEach(() => {
    time = 0;
    pause = createCompanyPause({ now: () => new Date(time) });
  });

  it('starts after 2 tries in a row, only for this company', () => {
    pause.addMiss('A');
    expect(pause.isPaused('A')).toBe(false);

    pause.addMiss('A');

    expect(pause.isPaused('A')).toBe(true);
    expect(pause.isPaused('B')).toBe(false);
  });

  it('ends after exactly 2 minutes', () => {
    pause.addMiss('A');
    pause.addMiss('A');

    time = 2 * MINUTE - 1;
    expect(pause.isPaused('A')).toBe(true);
    time = 2 * MINUTE;
    expect(pause.isPaused('A')).toBe(false);
  });

  it('starts again after only 1 more try without an answer', () => {
    pause.addMiss('A');
    pause.addMiss('A');
    time = 5 * MINUTE;

    pause.addMiss('A');

    expect(pause.isPaused('A')).toBe(true);
  });

  it('forgets everything after an answer', () => {
    pause.addMiss('A');
    pause.clear('A');
    pause.addMiss('A');
    expect(pause.isPaused('A')).toBe(false);

    pause.addMiss('A');
    pause.clear('A');
    expect(pause.isPaused('A')).toBe(false);
  });
});
