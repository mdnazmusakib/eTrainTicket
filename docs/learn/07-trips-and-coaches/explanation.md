# P1 subtask 3: Trips and coaches

**Date:** 2026-12-14 · **Branch:** `feature/database-reference-data` · **Requirements:** R2.2, R2.4, R6.2, R24.1 to R24.3 (BR-10, BR-13, BR-16, BR-42, BR-46); all "In Progress"

**Two versions:** `tripGeneration.service.js` has a beginner version in [beginner/tripGeneration.beginner.js](beginner/tripGeneration.beginner.js). The other files are short rules or settings, so they have one clean version.

## 1. The idea with a small example

A **train** is a timetable: "701 leaves at 07:00, not on Mondays". A **trip** is one real journey: "701 on Tuesday 15 December 2026". People book a seat on a trip, not on a timetable.

`npm run db:trips` creates the trips for today and the next 10 days, and gives every trip its coaches:

| | Coaches | Seats |
|---|---|---|
| Day train | 19 | 981 |
| Night train (also AC_B and F_BERTH) | 21 | 1,021 |

Starting on Monday 14 December 2026, that is **1,174 trips and 22,922 coaches**. Seats are not saved: `buildCoachGrid` makes them when they are needed (AD-05).

## 2. New words

| Word | Simple meaning |
|---|---|
| **Service date** | The date in Bangladesh on which the train leaves its first station. |
| **Time zone / UTC** | UTC is the world's reference clock. Bangladesh is always 6 hours ahead of it. |
| **Enum** | A database type with a fixed list of values. Any other value is refused. |
| **Batch insert** | Many rows in one command, instead of one command per row. |
| **Race condition** | Two runs at the same moment disturb each other. |
| **Idempotent** | Running it again changes nothing. |

## 3. Files

| File | Lines | Job |
|---|---|---|
| `backend/prisma/schema.prisma` | 76-122 | Changed: `CoachClass`, `Trip`, `Coach` |
| `backend/prisma/migrations/20261214104813_create_trips_coaches/migration.sql` | 1-42 | New. Made by Prisma; it only adds things |
| `backend/src/config/business.js` | 1-48 | New. 11 days, the coaches and their codes |
| `backend/src/domain/serviceDate.js` | 1-59 | New. Dates and times in Bangladesh |
| `backend/src/domain/coachComposition.js` | 1-25 | New. Builds the 19 or 21 coaches |
| `backend/src/domain/nightTrain.js` | 27-38 | Changed: `runsAsNightTrain` |
| `backend/src/repositories/trip.repository.js` | 1-31 | New. Saves trips and coaches |
| `backend/src/repositories/train.repository.js` | 68-97 | Changed: `findRegularTrains` |
| `backend/src/services/tripGeneration.service.js` | 1-78 | New. Puts the steps together |
| `backend/prisma/generateTrips.js` | 1-26 | New. The command |
| `backend/package.json` | scripts | Changed: `db:trips` |
| `backend/tests/...` | | 3 new test files; `nightTrain.test.js` and `testDatabase.js` changed |
| `.github/workflows/ci.yml` | 81-82 | Changed: CI also runs `db:trips` |

No package was added.

## 4. The tables

- **`Trip`:** `@@unique([trainId, serviceDate])` (line 102) means one trip per train per day. This is the real protection against doubles.
- **`Coach`:** a code and a position can each be used once per trip (lines 120-121). The code is text, so an extra coach can be called `XTRA-KA` later.
- **Deleting:** a train with trips cannot be deleted (`Restrict`). Deleting a trip also deletes its coaches (`Cascade`).

## 5. The rules

### `serviceDate.js`

- **`toServiceDate` (21):** at 18:30 UTC on 14 December it is already 00:30 on 15 December in Bangladesh. So we add 6 hours first, and then cut off the time. Without this, a run between midnight and 06:00 would use yesterday.
- **`runsOnDate` (44):** compares the weekday with the off day. `null` is never equal to a weekday, so a daily train always runs. Only the **departure** counts: a train that left on Saturday night may still arrive on its off day, Sunday.
- **`toDepartureMoment` (53):** 07:00 in Dhaka is 01:00 UTC.

### `coachComposition.js`, `buildCoaches` (12)

1. Lines 13-15 remove the berth classes for a day train.
2. Line 16 turns "SHOVAN × 6" into six separate coaches.
3. Lines 17-22 give each coach its code, position and number of seats.

Berths are last in the list, so every other class has the same codes on every train: KA to CHA are always SHOVAN.

### `nightTrain.js`, `runsAsNightTrain` (34)

`isNightOverride ?? isNightComputed`. With `||`, an organizer's `false` would be ignored, because `||` skips every "empty" value. `??` skips only `null` and `undefined`.

## 6. `tripGeneration.service.js`

- **`generateTrips` (60):** finds today in Bangladesh, loads the trains once, then handles one day after the other. `now` is a parameter, so a test can choose the date.
- **`generateDay` (18):**
  1. Lines 19-21 keep the trains that run on this date.
  2. Lines 22-27 prepare the coaches of each train.
  3. Line 31 opens **one transaction per day**.
  4. Lines 32-39 insert all trips of the day. The database skips those that exist and returns **only the new ones**.
  5. Lines 40-45 insert coaches for those new trips only.

**Who calls it?** `prisma/generateTrips.js` today; a daily job in P4 (BR-37).

**If something fails:** that day is undone completely. Earlier days stay, and the next run adds what is missing.

**Good to know:** existing trips never change. If the organizer changes the night setting of a train, only trips created later follow it.

## 7. Beginner vs industrial

This time the difference is not only style. The beginner version passes 15 of the 17 database tests. The other 2 show real bugs.

| Question | Beginner (snapshot lines) | Industrial (real lines) | Why it matters |
|---|---|---|---|
| Does the trip exist already? | Asks first, then inserts (32-39) | Inserts, and the database skips duplicates (service 32-39) | **Bug 1:** when 5 runs start together, two can both hear "no" and then insert. The beginner version crashes. |
| What if saving coaches fails? | The trip stays without coaches (39-51) | The whole day is undone (31) | **Bug 2:** the next run sees the trip and skips it, so it would never get coaches. |
| How many database commands? | One per trip and one per coach: about 24,000 | Two groups per day | The tests of the beginner version took 63 seconds. The whole industrial test suite, with more tests, took 35. |
| Where is the Prisma code? | In the service | In repositories | The service shows only the steps. |

**Why a fixed order of trains?** (`train.repository.js` line 81) Two runs insert the same rows in the same order, so the second waits for the first. In different orders, each could wait for the other forever. That is a **deadlock**.

**Alternative:** one transaction for all 11 days. It is simpler to describe, but one bad day would undo everything.

## 8. Tests

**`serviceDate.test.js` and `coachComposition.test.js`** need no database. They check midnight in Dhaka, month and year end, 29 February, off days, the 19 and 21 coaches, and the exact order of the codes.

**`tripGeneration.test.js`** uses the real database `etrain_test`, never `etrain_dev`.

| Lines | What it checks |
|---|---|
| 62-85 | 1,174 trips and 22,922 coaches; the right number for each of the 11 days |
| 87-96 | Train 701 has no trip on Monday; 07:00 is stored correctly |
| 98-119 | 981 and 1,021 seats; no berth coach on a day train |
| 121-143 | A second run changes nothing; the next day adds only one new date |
| 151-180 | The organizer's night choice; special trains are skipped |
| 182-193 | 5 runs at the same moment create every trip once |
| 195-210 | A failure leaves no trip without coaches |
| 213-264 | The database refuses doubles; `XTRA-KA` is accepted |

The expected number of trips per day is counted from the JSON file inside the test, not with the code being tested.

**Arrange-Act-Assert example (195-210):** Arrange: a database client whose coach insert always fails. Act: generate one day. Assert: the error arrives, and there are 0 trips.

**Mutation check.** I broke the code on purpose, ran all tests, and put it back:

| Broken on purpose | Failed tests |
|---|---|
| No `skipDuplicates` | 4 |
| No transaction | 1 |
| UTC instead of Bangladesh time | 6 |
| Berths on day trains instead of night trains | 12 |
| `\|\|` instead of `??` | 1 |
| Special trains included | 1 |

## 9. Results

| Command | Result |
|---|---|
| `npm test` in `backend/` | 184 passed (152 unit and API, 32 integration); 41 are new |
| `npm test` in `frontend/` | 11 passed |
| `npm test` in `e2e/` | 2 passed |
| First `npm run db:trips` | `1174 trips and 22922 coaches added` |
| Second `npm run db:trips` | `0 trips and 0 coaches added` |

## 10. What is not finished

- **The daily job** comes in P4. Until then, run `npm run db:trips` when you need new days. So R2.2 stays "In Progress".
- **The error 400** for a berth coach on a day train needs the organizer's API (P8). So R6.2 stays "In Progress".
- **Quotas, standing counters and the trip status** come with their own features.

## 11. Try it yourself

```bash
cd backend
npm run db:generate
npm run db:migrate
npm run db:trips
npm run db:trips
```

The second `db:trips` on the same day should add 0 trips. To look at the rows, run `npx prisma studio` and open `Trip` and `Coach`.
