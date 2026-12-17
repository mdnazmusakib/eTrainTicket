// P1 subtask 2: seat layouts (2026-12-14).
// Study snapshot, not maintained, not imported by the app.
// It was src/domain/seatLayouts.js and passed the same tests as the industrial version.

function buildCoachGrid(classCode) {
  const rows = [];
  let aisleAfterColumn = null;
  let gapsAfterRows = [];
  let seatCount = 0;

  if (classCode === 'AC_B' || classCode === 'F_BERTH') {
    const rowCount = classCode === 'AC_B' ? 9 : 11;
    for (let row = 1; row <= rowCount; row = row + 1) {
      rows.push([{ type: 'BERTH' }, { type: 'BERTH' }]);
      seatCount = seatCount + 2;
    }
    gapsAfterRows =
      classCode === 'AC_B' ? [1, 3, 4, 5, 6, 8] : [2, 4, 5, 6, 7, 9];
  } else if (classCode === 'AC_S' || classCode === 'F_SEAT') {
    for (let row = 1; row <= 11; row = row + 1) {
      rows.push([{ type: 'SEAT' }, { type: 'SEAT' }, { type: 'SEAT' }]);
      seatCount = seatCount + 3;
    }
    gapsAfterRows = [2, 4, 5, 6, 7, 9];
  } else if (
    classCode === 'F_CHAIR' ||
    classCode === 'S_CHAIR' ||
    classCode === 'SHOVAN' ||
    classCode === 'SNIGDHA'
  ) {
    aisleAfterColumn = 2;
    let rowCount = 16;
    if (classCode === 'F_CHAIR') rowCount = 14;
    if (classCode === 'SHOVAN') rowCount = 17;
    if (classCode === 'SHOVAN') gapsAfterRows = [9];
    if (classCode === 'S_CHAIR' || classCode === 'SNIGDHA') gapsAfterRows = [8];

    for (let row = 1; row <= rowCount; row = row + 1) {
      const cells = [];
      for (let column = 1; column <= 4; column = column + 1) {
        let isEmpty = false;
        if (classCode === 'F_CHAIR') {
          isEmpty = (row === 1 || row === 14) && column === 3;
        }
        if (classCode === 'S_CHAIR') {
          isEmpty = (row <= 2 && column === 1) || (row >= 15 && column === 4);
        }
        if (classCode === 'SHOVAN') {
          isEmpty = (row <= 2 && column > 1) || (row >= 16 && column < 4);
        }
        if (classCode === 'SNIGDHA') {
          isEmpty = (row === 1 && column > 1) || (row >= 15 && column < 4);
        }

        if (isEmpty) {
          cells.push({ type: 'EMPTY' });
        } else {
          cells.push({ type: 'SEAT' });
          seatCount = seatCount + 1;
        }
      }
      rows.push(cells);
    }
  } else {
    throw new Error(`Unknown coach class: "${classCode}"`);
  }

  let nextNumber = 1;
  for (const cells of rows) {
    if (
      classCode === 'AC_S' ||
      classCode === 'F_SEAT' ||
      classCode === 'S_CHAIR' ||
      classCode === 'SNIGDHA'
    ) {
      for (let i = cells.length - 1; i >= 0; i = i - 1) {
        if (cells[i].type === 'EMPTY') {
          cells[i].seatNumber = null;
        } else {
          cells[i].seatNumber = nextNumber;
          nextNumber = nextNumber + 1;
        }
      }
    } else {
      for (let i = 0; i < cells.length; i = i + 1) {
        if (cells[i].type === 'EMPTY') {
          cells[i].seatNumber = null;
        } else {
          cells[i].seatNumber = nextNumber;
          nextNumber = nextNumber + 1;
        }
      }
    }
  }

  return { classCode, seatCount, aisleAfterColumn, gapsAfterRows, rows };
}

function formatSeatLabel(coachCode, classCode, seatNumber) {
  if (classCode === 'AC_B' || classCode === 'F_BERTH') {
    if (seatNumber % 2 === 1) {
      return coachCode + '-LO-' + seatNumber;
    }
    return coachCode + '-UP-' + seatNumber;
  }
  return coachCode + '-' + seatNumber;
}

module.exports = { buildCoachGrid, formatSeatLabel };
