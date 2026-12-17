const { getCoachClass } = require('./coachClasses');

/**
 * @typedef {object} Cell
 * @property {'SEAT' | 'BERTH' | 'EMPTY'} type EMPTY = door or washroom, can never be booked
 * @property {number | null} seatNumber unique inside one coach; null for an EMPTY cell
 */

/**
 * @typedef {object} CoachGrid
 * @property {string} classCode
 * @property {number} seatCount how many places can be booked
 * @property {number | null} aisleAfterColumn 2 = the aisle is after the 2nd column; null = no aisle drawn
 * @property {number[]} gapsAfterRows rows followed by a space: a cabin wall or the middle of the coach
 * @property {Cell[][]} rows front to back; each row from the left window to the right window
 */

/**
 * @typedef {object} Layout
 * @property {'LEFT_TO_RIGHT' | 'RIGHT_TO_LEFT'} numbering how the seat numbers run in every row
 * @property {string[]} picture
 */

const EMPTY_PLACE = '.';
const AISLE = '|';
const GAP = '';

// AC_S and F_SEAT have the same cabins (R27.3, R27.4).
const THREE_SEAT_CABINS = [
  '###',
  '###',
  GAP,
  '###',
  '###',
  GAP,
  '###',
  GAP,
  '###',
  GAP,
  '###',
  GAP,
  '###',
  '###',
  GAP,
  '###',
  '###',
];

/**
 * One picture per coach class, front of the coach first (R27, BR-45).
 *   #  a place to book      .  door or washroom
 *   |  the aisle            an empty line is a gap between rows
 *
 * WHY pictures: they can be compared with BR-45 and the seat map images by eye.
 * A new coach class needs only a new entry here, no new code.
 *
 * WHY the numbering differs: each class follows its own screenshot (BR-45,
 * corrected on 2026-12-14).
 *
 * @type {Record<string, Layout>}
 */
const LAYOUTS = {
  AC_B: {
    numbering: 'LEFT_TO_RIGHT',
    picture: [
      '##',
      GAP,
      '##',
      '##',
      GAP,
      '##',
      GAP,
      '##',
      GAP,
      '##',
      GAP,
      '##',
      '##',
      GAP,
      '##',
    ],
  },
  F_BERTH: {
    numbering: 'LEFT_TO_RIGHT',
    picture: [
      '##',
      '##',
      GAP,
      '##',
      '##',
      GAP,
      '##',
      GAP,
      '##',
      GAP,
      '##',
      GAP,
      '##',
      '##',
      GAP,
      '##',
      '##',
    ],
  },
  AC_S: { numbering: 'RIGHT_TO_LEFT', picture: THREE_SEAT_CABINS },
  F_SEAT: { numbering: 'RIGHT_TO_LEFT', picture: THREE_SEAT_CABINS },
  F_CHAIR: {
    numbering: 'LEFT_TO_RIGHT',
    picture: ['##|.#', ...Array(12).fill('##|##'), '##|.#'],
  },
  S_CHAIR: {
    numbering: 'RIGHT_TO_LEFT',
    picture: [
      '.#|##',
      '.#|##',
      ...Array(6).fill('##|##'),
      GAP,
      ...Array(6).fill('##|##'),
      '##|#.',
      '##|#.',
    ],
  },
  SHOVAN: {
    numbering: 'LEFT_TO_RIGHT',
    picture: [
      '#.|..',
      '#.|..',
      ...Array(7).fill('##|##'),
      GAP,
      ...Array(6).fill('##|##'),
      '..|.#',
      '..|.#',
    ],
  },
  SNIGDHA: {
    numbering: 'RIGHT_TO_LEFT',
    picture: [
      '#.|..',
      ...Array(7).fill('##|##'),
      GAP,
      ...Array(6).fill('##|##'),
      '..|.#',
      '..|.#',
    ],
  },
};

/** Finds after which rows the picture has an empty line. */
function findGaps(picture) {
  const gapsAfterRows = [];
  let rowCount = 0;

  for (const line of picture) {
    if (line === GAP) {
      gapsAfterRows.push(rowCount);
    } else {
      rowCount += 1;
    }
  }

  return gapsAfterRows;
}

/**
 * Writes the seat numbers into the rows, front to back, skipping EMPTY cells.
 * It changes the cells it receives.
 */
function numberSeats(rows, numbering) {
  let nextNumber = 1;

  for (const row of rows) {
    const inOrder = numbering === 'RIGHT_TO_LEFT' ? row.toReversed() : row;

    for (const cell of inOrder) {
      if (cell.type === 'EMPTY') continue;
      cell.seatNumber = nextNumber;
      nextNumber += 1;
    }
  }
}

/**
 * Builds the seat grid of one coach (R2.4, R27). Each call returns new objects,
 * so a caller may change its own grid safely.
 *
 * @param {string} classCode for example 'SHOVAN'
 * @returns {CoachGrid}
 * @throws {Error} when the class does not exist
 */
function buildCoachGrid(classCode) {
  const placeType = getCoachClass(classCode).hasBerths ? 'BERTH' : 'SEAT';
  const { numbering, picture } = LAYOUTS[classCode];
  const rowLines = picture.filter((line) => line !== GAP);
  const aisleIndex = rowLines[0].indexOf(AISLE);

  const rows = rowLines.map((line) =>
    [...line.replace(AISLE, '')].map((mark) => ({
      type: mark === EMPTY_PLACE ? 'EMPTY' : placeType,
      seatNumber: null,
    })),
  );

  numberSeats(rows, numbering);

  return {
    classCode,
    seatCount: rows.flat().filter((cell) => cell.type !== 'EMPTY').length,
    aisleAfterColumn: aisleIndex === -1 ? null : aisleIndex,
    gapsAfterRows: findGaps(picture),
    rows,
  };
}

/**
 * The text of one place inside its coach. In both berth classes odd numbers are
 * lower berths and even numbers upper ones (BR-46).
 *
 * @example formatPlace('SHOVAN', 12) // '12'
 * @example formatPlace('F_BERTH', 2) // 'UP-2'
 *
 * @param {string} classCode
 * @param {number} seatNumber
 * @returns {string}
 * @throws {Error} when the class does not exist
 */
function formatPlace(classCode, seatNumber) {
  if (!getCoachClass(classCode).hasBerths) {
    return String(seatNumber);
  }

  return `${seatNumber % 2 === 1 ? 'LO' : 'UP'}-${seatNumber}`;
}

/**
 * Builds the text people see on a seat and a ticket (BR-46).
 *
 * @example formatSeatLabel('KA', 'SHOVAN', 12) // 'KA-12'
 * @example formatSeatLabel('KHA', 'F_BERTH', 2) // 'KHA-UP-2'
 *
 * @param {string} coachCode
 * @param {string} classCode
 * @param {number} seatNumber
 * @returns {string}
 * @throws {Error} when the class does not exist
 */
function formatSeatLabel(coachCode, classCode, seatNumber) {
  return `${coachCode}-${formatPlace(classCode, seatNumber)}`;
}

module.exports = { buildCoachGrid, formatPlace, formatSeatLabel };
