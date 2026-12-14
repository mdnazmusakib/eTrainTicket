# P1 subtask 2: Seat layouts

**Date:** 2026-12-14 · **Branch:** `feature/database-reference-data` · **Requirements:** R27.1 to R27.8, R6.1, the first part of R2.4 (BR-45, BR-46); all "In Progress"

**Two versions:** `seatLayouts.js` has a beginner version in [beginner/seatLayouts.beginner.js](beginner/seatLayouts.beginner.js). `coachClasses.js` is a simple list, so it has one clean version.

## 1. The idea with a small example

The seat map page (phase P4) must draw a coach. It needs to know where the seats are, where the doors are, and which number each seat has.

We describe each coach as a small picture made of text. This is the front of a SHOVAN coach:

```
picture      numbers
#.|..        1  .  |  .  .
#.|..        2  .  |  .  .
##|##        3  4  |  5  6
```

`#` is a seat, `.` is a door or washroom, and `|` is the aisle. One function, `buildCoachGrid('SHOVAN')`, reads the picture and returns the seats with their numbers.

**Why is nothing saved in the database?** Every SHOVAN coach has the same 56 seats. Saving them for every trip would be about 1.2 million rows for 11 days. Later, a coach row will only say "coach KA is a SHOVAN coach", and this function gives its seats (AD-05).

## 2. New words

| Word | Simple meaning |
|---|---|
| **Data-driven code** | The differences are in data (the pictures), not in `if` statements. |
| **Factory** | One function that builds a complete object for you. You say which kind; it knows how. |
| **Grid** | A list of rows, and each row is a list of cells. |
| **Frozen object** (`Object.freeze`) | An object that cannot be changed. |
| **Table test** (`it.each`, `describe.each`) | One test that runs for every row of a table. |

## 3. Files

| File | Lines | Job |
|---|---|---|
| `backend/src/domain/coachClasses.js` | 1-76 | New. The 8 classes: name, AC or not, berths or seats |
| `backend/src/domain/seatLayouts.js` | 1-236 | New. The 8 pictures, the Factory and the seat label |
| `backend/tests/unit/coachClasses.test.js` | 1-37 | New |
| `backend/tests/unit/seatLayouts.test.js` | 1-257 | New |
| `docs/BUSINESS_RULES.md` | BR-45 and section 4 | Changed: the seat number direction |

No package, table or migration was added.

## 4. `seatLayouts.js`

- **Lines 29-47, `THREE_SEAT_CABINS`:** AC_S and F_SEAT have the same cabins, so the picture is written once.
- **Lines 62-146, `LAYOUTS`:** one entry per class: the direction of the numbers and the picture. `...Array(7).fill('##|##')` means "7 full rows".
- **Lines 149-162, `findGaps`:** an empty line in the picture is a space between rows: a cabin wall or the middle of the coach. The function returns the row numbers before each space, for example `[9]` for SHOVAN.
- **Lines 168-180, `numberSeats`:** goes through the rows from front to back and gives each seat the next number. For `RIGHT_TO_LEFT` it walks through a reversed copy of the row. The copy holds the **same cell objects**, so the numbers land in the real grid, and the order of the real row does not change.
- **Lines 190-212, `buildCoachGrid`:** the Factory.
  1. Line 191 finds the class. An unknown class stops here with a clear error.
  2. Lines 193-194 remove the gap lines and find the aisle.
  3. Lines 196-201 turn every character into a cell.
  4. Line 203 adds the numbers.
  5. Line 207 **counts** the seats. We do not write "56" in the code, so the number can never disagree with the picture. The tests know that it must be 56.
- **Lines 226-234, `formatSeatLabel`:** `KA-12` for a seat; `KHA-LO-1` (lower) and `KHA-UP-2` (upper) for a berth.

**Who calls it?** Only the tests today. Next: coaches on trips (subtask 3), then the seat map and the booking check (P4).

**Example:** `buildCoachGrid('SNIGDHA')`, row 2, from left window to right window: 5, 4, 3, 2. Row 1 has only seat 1, at the left window.

### `coachClasses.js`

`getCoachClass(code)` uses `Object.hasOwn` (line 69). Every JavaScript object has hidden members such as `toString`. Without this check, `getCoachClass('toString')` would return a function instead of an error. This matters later, when the code comes from a web address that anybody can type.

## 5. Which way do the numbers run?

BR-45 said "right to left, as in the screenshots". When I enlarged the images, four of them ran the other way. You decided on 2026-12-14: **follow the screenshots, class by class.**

| Left to right | Right to left |
|---|---|
| SHOVAN, F_CHAIR, AC_B, F_BERTH | AC_S, F_SEAT, S_CHAIR, SNIGDHA |

S_CHAIR and SNIGDHA have 16 rows here (your decision in BR-45), but their images show 17 and 15 rows. So the direction is the same as in the image, but some seats have a different place.

## 6. Beginner vs industrial

Both versions pass the same tests. Here the industrial version does not give a different result. It is easier to read, check and extend.

| Question | Beginner (snapshot lines) | Industrial (real lines) | Why it matters |
|---|---|---|---|
| Where is the shape of a coach? | In `if` rules such as `row <= 2 && column > 1` (41-53) | In a picture (62-146) | You can compare a picture with BR-45 by eye. |
| How do I add a 9th class? | Change the conditions in several places | Add one entry to each list | Old coaches cannot break by accident. |
| Numbering code | Two almost equal loops (69-95) | One loop (168-180) | A fix is needed in only one place. |
| Seat or berth? | Class names repeated (11, 100) | Asked from `coachClasses.js` (191, 227) | One source of truth. |
| Documentation | None | JSDoc types | The editor shows what a cell contains. |

**Pattern used: Factory.** The problem: 8 coaches with different shapes must become the same kind of grid. Good: callers do not know about pictures. Bad: one more step to understand. Simpler alternative: write all 331 seats by hand, which is long and easy to get wrong.

**Alternative:** a `Seat` table in the database. It is easy to imagine, but needs about 100 times more rows (AD-05).

## 7. Tests

**`seatLayouts.test.js`** uses a table, `EXPECTED` (lines 18-160), with one entry per class. It comes from BR-45 and the images, not from the code. If the test copied the code's pictures, both could be wrong together.

| Lines | What it checks |
|---|---|
| 163-167 | Every class is in the table, so a new class cannot be forgotten |
| 173-178 | The number of seats: 18, 22, 33, 33, 54, 60, 56, 55 |
| 180-186 | Rows and columns |
| 188-190 | The exact door and washroom places |
| 192-195 | The aisle and the gaps |
| 197-206 | The numbers in chosen rows, so a wrong direction is found |
| 208-217 | Every number from 1 to the total appears once |
| 219-227 | Berths only in AC_B and F_BERTH |
| 230-235 | Unknown classes are refused |
| 237-241 | Changing one grid does not change the next one |
| 244-257 | The labels |

**Why so many checks?** The total alone is weak. If a door moves to another place, there are still 60 seats.

### Real results (2026-12-14)

```
backend   npm test     143 passed (128 unit and API, 15 with etrain_test)
frontend  npm test      11 passed, build OK
e2e       npm test       2 passed
lint and format: no problems in all three
```

**Mutation checks** (break the code on purpose, then restore it). All were caught:

| Change | Failed tests |
|---|---|
| SHOVAN numbered right to left | 1 |
| Doors also get a number | 8 |
| LO and UP swapped | 4 |
| One empty place moved, same total | 2 |
| One row too many in S_CHAIR | 5 |
| Gap one row too late | 7 |

## 8. Check it yourself

In `backend/`:

1. Run `npm run test:unit`. It needs no database.
2. See the numbers of a SHOVAN coach:

```powershell
node -e "require('./src/domain/seatLayouts').buildCoachGrid('SHOVAN').rows.forEach(r => console.log(r.map(c => c.seatNumber ?? '.').join(' ')))"
```

3. Compare it with `docs/seat-layouts/SHOVAN.png`. Then try `AC_S` and see the other direction.
4. Question for you: why does the test not only check that SHOVAN has 56 seats?
