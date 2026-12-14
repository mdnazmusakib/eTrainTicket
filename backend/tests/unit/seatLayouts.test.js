const { COACH_CLASSES } = require('../../src/domain/coachClasses');
const {
  buildCoachGrid,
  formatSeatLabel,
} = require('../../src/domain/seatLayouts');

/** Every [row, column] without a seat. Rows and columns start at 1; column 1 is the left window. */
function findEmptyCells({ rows }) {
  return rows.flatMap((cells, rowIndex) =>
    cells.flatMap((cell, columnIndex) =>
      cell.type === 'EMPTY' ? [[rowIndex + 1, columnIndex + 1]] : [],
    ),
  );
}

// WHY the empty cells are written out: this list comes from BR-45 and the seat
// map images, not from the code. Copying the code's own data would prove nothing.
const EXPECTED = [
  {
    classCode: 'AC_B',
    seatCount: 18,
    size: [9, 2],
    aisleAfterColumn: null,
    gapsAfterRows: [1, 3, 4, 5, 6, 8],
    numbersInRow: {
      1: [1, 2],
      2: [3, 4],
      9: [17, 18],
    },
    emptyCells: [],
  },
  {
    classCode: 'F_BERTH',
    seatCount: 22,
    size: [11, 2],
    aisleAfterColumn: null,
    gapsAfterRows: [2, 4, 5, 6, 7, 9],
    numbersInRow: {
      1: [1, 2],
      2: [3, 4],
      11: [21, 22],
    },
    emptyCells: [],
  },
  {
    classCode: 'AC_S',
    seatCount: 33,
    size: [11, 3],
    aisleAfterColumn: null,
    gapsAfterRows: [2, 4, 5, 6, 7, 9],
    numbersInRow: {
      1: [3, 2, 1],
      2: [6, 5, 4],
      11: [33, 32, 31],
    },
    emptyCells: [],
  },
  {
    classCode: 'F_SEAT',
    seatCount: 33,
    size: [11, 3],
    aisleAfterColumn: null,
    gapsAfterRows: [2, 4, 5, 6, 7, 9],
    numbersInRow: {
      1: [3, 2, 1],
      2: [6, 5, 4],
      11: [33, 32, 31],
    },
    emptyCells: [],
  },
  {
    classCode: 'F_CHAIR',
    seatCount: 54,
    size: [14, 4],
    aisleAfterColumn: 2,
    gapsAfterRows: [],
    numbersInRow: {
      1: [1, 2, null, 3],
      2: [4, 5, 6, 7],
      14: [52, 53, null, 54],
    },
    emptyCells: [
      [1, 3],
      [14, 3],
    ],
  },
  {
    classCode: 'S_CHAIR',
    seatCount: 60,
    size: [16, 4],
    aisleAfterColumn: 2,
    gapsAfterRows: [8],
    numbersInRow: {
      1: [null, 3, 2, 1],
      2: [null, 6, 5, 4],
      3: [10, 9, 8, 7],
      9: [34, 33, 32, 31],
      16: [60, 59, 58, null],
    },
    emptyCells: [
      [1, 1],
      [2, 1],
      [15, 4],
      [16, 4],
    ],
  },
  {
    classCode: 'SHOVAN',
    seatCount: 56,
    size: [17, 4],
    aisleAfterColumn: 2,
    gapsAfterRows: [9],
    numbersInRow: {
      1: [1, null, null, null],
      2: [2, null, null, null],
      3: [3, 4, 5, 6],
      10: [31, 32, 33, 34],
      17: [null, null, null, 56],
    },
    emptyCells: [
      [1, 2],
      [1, 3],
      [1, 4],
      [2, 2],
      [2, 3],
      [2, 4],
      [16, 1],
      [16, 2],
      [16, 3],
      [17, 1],
      [17, 2],
      [17, 3],
    ],
  },
  {
    classCode: 'SNIGDHA',
    seatCount: 55,
    size: [16, 4],
    aisleAfterColumn: 2,
    gapsAfterRows: [8],
    numbersInRow: {
      1: [1, null, null, null],
      2: [5, 4, 3, 2],
      9: [33, 32, 31, 30],
      15: [null, null, null, 54],
      16: [null, null, null, 55],
    },
    emptyCells: [
      [1, 2],
      [1, 3],
      [1, 4],
      [15, 1],
      [15, 2],
      [15, 3],
      [16, 1],
      [16, 2],
      [16, 3],
    ],
  },
];

describe('buildCoachGrid (R27, BR-45)', () => {
  it('is tested for every coach class', () => {
    expect(EXPECTED.map(({ classCode }) => classCode).sort()).toEqual(
      Object.keys(COACH_CLASSES).sort(),
    );
  });

  describe.each(EXPECTED)('$classCode', (expected) => {
    const grid = buildCoachGrid(expected.classCode);
    const cells = grid.rows.flat();

    it(`has ${expected.seatCount} places to book`, () => {
      const bookable = cells.filter((cell) => cell.type !== 'EMPTY');

      expect(bookable).toHaveLength(expected.seatCount);
      expect(grid.seatCount).toBe(expected.seatCount);
    });

    it(`is ${expected.size.join(' x ')}, and every row has the same width`, () => {
      const [rowCount, columnCount] = expected.size;

      expect(grid.rows.map((row) => row.length)).toEqual(
        Array(rowCount).fill(columnCount),
      );
    });

    it('is empty only at the door and washroom places', () => {
      expect(findEmptyCells(grid)).toEqual(expected.emptyCells);
    });

    it('has its aisle and gaps in the right places', () => {
      expect(grid.aisleAfterColumn).toBe(expected.aisleAfterColumn);
      expect(grid.gapsAfterRows).toEqual(expected.gapsAfterRows);
    });

    it('numbers the places in the same direction as the screenshot', () => {
      const numbersInRow = Object.fromEntries(
        Object.keys(expected.numbersInRow).map((row) => [
          row,
          grid.rows[row - 1].map((cell) => cell.seatNumber),
        ]),
      );

      expect(numbersInRow).toEqual(expected.numbersInRow);
    });

    it(`uses every number from 1 to ${expected.seatCount} once`, () => {
      const numbers = cells
        .filter((cell) => cell.type !== 'EMPTY')
        .map((cell) => cell.seatNumber)
        .sort((a, b) => a - b);

      expect(numbers).toEqual(
        Array.from({ length: expected.seatCount }, (_, index) => index + 1),
      );
    });

    it('uses berths only in berth classes', () => {
      const placeType = COACH_CLASSES[expected.classCode].hasBerths
        ? 'BERTH'
        : 'SEAT';
      const types = new Set(cells.map((cell) => cell.type));
      types.delete('EMPTY');

      expect([...types]).toEqual([placeType]);
    });
  });

  it.each(['VIP', 'shovan', undefined, 'toString'])(
    'refuses the unknown class %p',
    (classCode) => {
      expect(() => buildCoachGrid(classCode)).toThrow('Unknown coach class');
    },
  );

  it('gives every caller its own grid', () => {
    buildCoachGrid('SHOVAN').rows[0][0].type = 'EMPTY';

    expect(buildCoachGrid('SHOVAN').rows[0][0].type).toBe('SEAT');
  });
});

describe('formatSeatLabel (BR-46)', () => {
  it.each([
    ['KA', 'SHOVAN', 12, 'KA-12'],
    ['KHA', 'F_BERTH', 1, 'KHA-LO-1'],
    ['KHA', 'F_BERTH', 2, 'KHA-UP-2'],
    ['GA', 'AC_B', 17, 'GA-LO-17'],
    ['GA', 'AC_B', 18, 'GA-UP-18'],
  ])(
    'coach %s, class %s, number %i -> %s',
    (coach, classCode, number, label) => {
      expect(formatSeatLabel(coach, classCode, number)).toBe(label);
    },
  );
});
