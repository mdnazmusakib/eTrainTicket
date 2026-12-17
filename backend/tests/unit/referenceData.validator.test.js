const {
  parseReferenceData,
} = require('../../src/validators/referenceData.validator');

const realStations = require('../../../data/stations.json');
const realTrains = require('../../../data/trains_updated.json');

/** A small valid timetable. Each test breaks exactly one thing in its own copy. */
function validData() {
  return {
    stations: [
      { code: 'AAA', nameEn: 'A', nameBn: 'A' },
      { code: 'BBB', nameEn: 'B', nameBn: 'B' },
      { code: 'CCC', nameEn: 'C', nameBn: 'C' },
    ],
    trains: [
      {
        number: 1,
        nameEn: 'Test Express',
        nameBn: 'Test Express',
        offDay: null,
        offDayNames: null,
        stops: [
          { station: 'AAA', depart: '23:50', km: 0 },
          { station: 'BBB', arrive: '23:57', depart: '00:00+1', km: 10 },
          { station: 'CCC', arrive: '00:00+1', km: 20 },
        ],
      },
    ],
  };
}

describe('parseReferenceData', () => {
  it('accepts the real data files', () => {
    const data = { stations: realStations, trains: realTrains };

    expect(() => parseReferenceData(data)).not.toThrow();
  });

  it('accepts a wait across midnight and a zero-minute leg', () => {
    expect(() => parseReferenceData(validData())).not.toThrow();
  });

  it.each([
    [
      'a repeated station code',
      'station code AAA is repeated',
      (d) => d.stations.push(d.stations[0]),
    ],
    [
      'a repeated train number',
      'train number 1 is repeated',
      (d) => d.trains.push(d.trains[0]),
    ],
    ['an empty name', 'nameEn', (d) => (d.stations[0].nameEn = ' ')],
    ['an off day of 7', 'offDay', (d) => (d.trains[0].offDay = 7)],
    [
      'a misspelled time',
      'must look like',
      (d) => (d.trains[0].stops[0].depart = '9:50'),
    ],
    [
      'an unknown station',
      'stop XXX: unknown station',
      (d) => (d.trains[0].stops[1].station = 'XXX'),
    ],
    [
      'a station visited twice',
      'station AAA is repeated',
      (d) => (d.trains[0].stops[2].station = 'AAA'),
    ],
    [
      'an origin that is not km 0',
      'the origin must be at km 0',
      (d) => (d.trains[0].stops[0].km = 1),
    ],
    [
      'km that does not increase',
      'stop CCC: km must increase',
      (d) => (d.trains[0].stops[2].km = 10),
    ],
    [
      'an arrival at the origin',
      'except the origin',
      (d) => (d.trains[0].stops[0].arrive = '23:40'),
    ],
    [
      'a missing arrival',
      'except the origin',
      (d) => delete d.trains[0].stops[1].arrive,
    ],
    [
      'a missing departure',
      'except the last',
      (d) => delete d.trains[0].stops[1].depart,
    ],
    [
      'a departure at the last stop',
      'except the last',
      (d) => (d.trains[0].stops[2].depart = '00:05+1'),
    ],
    [
      'a time that goes backwards',
      'stop BBB: time goes backwards',
      (d) => (d.trains[0].stops[1].arrive = '23:49'),
    ],
    ['a train with one stop', 'stops', (d) => (d.trains[0].stops.length = 1)],
  ])('refuses %s', (_name, message, breakData) => {
    const data = validData();
    breakData(data);

    expect(() => parseReferenceData(data)).toThrow(message);
  });

  it('lists every problem at once, not only the first', () => {
    const data = validData();
    data.trains[0].stops[1].station = 'XXX';
    data.trains[0].stops[2].km = 10;

    expect(() => parseReferenceData(data)).toThrow(
      /unknown station[\s\S]*km must increase/,
    );
  });
});
