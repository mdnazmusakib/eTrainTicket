# P1 subtask 1: Database with stations, trains and stops

**Date:** 2026-12-14 · **Branch:** `feature/database-reference-data` · **Requirements:** R2.1 (reference data), the night flag for R6.2 and R24.2 (BR-16); all "In Progress"

**Two versions:** only the seed service has a beginner version, in [beginner/seedReferenceData.beginner.js](beginner/seedReferenceData.beginner.js). The other files are small or configuration, so they have one clean version.

## 1. The idea with a small example

The file says: train 747 arrives at CHU at `23:57` and departs at `00:00+1` (the next day). We store it in three tables that point to each other.

**Station**

| id | code | nameEn |
|---|---|---|
| 5 | CHU | (its name) |

**Train**

| id | number | offDay | isNightComputed |
|---|---|---|---|
| 31 | 747 | ... | true |

**TrainStop**

| trainId | stopIndex | stationId | arriveMin | arriveDayOffset | departMin | departDayOffset |
|---|---|---|---|---|---|---|
| 31 | 7 | 5 | 1437 | 0 | 0 | 1 |

(The ids are only examples.) `1437` is 23 × 60 + 57. Numbers are easy to sort and compare; the text `00:00+1` is not.

**Why three tables?** A station is used by many trains, and a train has many stops. If we wrote the station name in every stop, one spelling fix would need changes in many rows. Now it is one row.

## 2. New words

| Word | Simple meaning |
|---|---|
| **PostgreSQL** | The program that keeps the data in tables. It runs on your PC as a Windows service. |
| **Prisma** | Lets us use the database from JavaScript, without writing SQL for normal work. |
| **Schema** | `schema.prisma`: the description of our tables. |
| **Migration** | A saved SQL file that changes the tables. Every computer runs the same files in the same order. |
| **Primary key** (`@id`) | The number that identifies one row. |
| **Foreign key** (`@relation`) | A column that points to a row in another table. The database refuses a pointer to nothing. |
| **Unique constraint** | The database refuses the same value twice. |
| **Index** | Like the index of a book: finds rows without reading the whole table. |
| **Seed** | A program that fills the tables with starting data. |
| **Upsert** | Update the row if it exists, insert it if not. |
| **Idempotent** | Running it twice gives the same result as running it once. |
| **Transaction** | A group of changes: all are saved, or none. |
| **Zod** | Checks that data has the shape and values we expect. |

## 3. Files

All paths start in `backend/` unless shown otherwise.

| File | Lines | Job |
|---|---|---|
| `prisma/schema.prisma` | 1-73 | The three tables |
| `prisma/migrations/20261214084346_create_stations_trains_stops/migration.sql` | 1-59 | The SQL Prisma made from it |
| `prisma/migrations/migration_lock.toml` | all | Remembers that we use PostgreSQL (made by Prisma) |
| `prisma.config.js` | 1-16 | Tells the Prisma commands where the schema, seed and database are |
| `prisma/seed.js` | 1-31 | The command `npm run db:seed` |
| `src/config/loadEnv.js` | 1-21 | Reads `backend/.env` |
| `src/lib/prisma.js` | 1-28 | Creates a database client |
| `src/domain/stopTime.js` | 1-27 | `'00:28+1'` → `{ minutes: 28, dayOffset: 1 }` |
| `src/domain/nightTrain.js` | 1-27 | The night-train rule (BR-16) |
| `src/validators/referenceData.validator.js` | 1-141 | Checks the two JSON files |
| `src/repositories/station.repository.js` | 1-24 | Saves stations |
| `src/repositories/train.repository.js` | 1-68 | Saves trains and stops |
| `src/services/seedReferenceData.service.js` | 1-110 | Puts all the steps together |
| `tests/helpers/`, `tests/unit/`, `tests/integration/` | new | Tests (section 8) |
| `jest.config.js` | 1-34 | Changed: two test groups |
| `package.json` | 11, 16-19, 22-25, 33, 36-38 | Changed: commands and packages |
| `.env.example` | 6-17 | Changed: two database addresses with fake values |
| `../.github/workflows/ci.yml` | 28-47, 63-66, 73-80 | Changed: PostgreSQL in CI |

No file was deleted.

## 4. The schema

- **`Station.code` and `Train.number` are `@unique`.** The seed finds existing rows by these, not by `id`.
- **`@@unique([trainId, stopIndex])`**: a train has only one stop at each position.
- **`@@unique([trainId, stationId])`**: a train stops only once at each station.
- **`@@index([stationId, trainId])`** is for the question the search will ask: "which trains stop at station A?"
- **`onDelete: Cascade`** (train): deleting a train also deletes its stops. **`onDelete: Restrict`** (station): the database refuses to delete a station that a train still uses.
- **`isNightComputed` and `isNightOverride`** are separate. The seed writes the first; the organizer writes the second. If they were one column, the next seed would erase the organizer's choice.

**A change from the plan.** The plan had one `dayOffset` per stop. The data showed two trains, 747 and 786, that arrive before midnight and depart after it. One number cannot store both days, so arrival and departure each have their own (AD-18 in ARCHITECTURE.md).

## 5. How one seed run works

```
npm run db:seed
  -> prisma/seed.js             reads .env and the two JSON files
  -> seedReferenceData()        service
       1. parseReferenceData()  checks everything; nothing is written yet
       2. $transaction starts
       3. upsertStations()      225 stations; returns code -> id
       4. saveTrain() x 122     turns times into numbers, calculates the night flag, saves the train
       5. saveChangedStops()    compares the stops with the database; rewrites only changed trains
       6. commit                everything becomes visible at once
  -> "Seed finished: 225 stations, 122 trains, 1669 stops."
```

### `seedReferenceData.service.js`

- **Lines 14-18, `parseOptionalTime`:** the origin has no arrival and the last stop has no departure. Those become `null`, which means "does not exist". `0` would be wrong: it means midnight.
- **Lines 21-34, `toStopRow`:** builds one row. `stationIdByCode.get('CGP')` gives the station's id.
- **Lines 37-50, `saveTrain`:** calls `isNightTrain(stops)` and saves the train. `{ trainId, ...stop }` copies the stop and adds the train's id.
- **Lines 53-71, `saveChangedStops`:** reads the saved stops with one query (54-57), groups them by train (58), and keeps only trains that differ (59-62). `isDeepStrictEqual` compares the contents of two lists; `===` would only ask if they are the same object in memory. If nothing changed, it stops at line 64.
- **Line 84:** the check comes first, so a bad file never starts a transaction.
- **Lines 88-107:** `tx` is the open transaction. Every repository call receives it. A call with `prisma` instead would be outside the transaction and could not be undone.
- **On failure:** any error inside makes PostgreSQL undo everything. `seed.js` prints `Seed failed: ...` and sets exit code 1, so CI turns red.

### `referenceData.validator.js`

- **Lines 15-35** check each item alone. `strictObject` also refuses unknown fields, so a typo such as `arive` is an error, not a silently missing time.
- **Lines 59-98, `checkRoute`** checks the whole route: known stations, km that increases, times that never go backwards.
- **Line 87** uses `<`, not `<=`: the timetable has 8 legs that take zero minutes. We load them as given.
- **Lines 8-13, `abort: true`:** a test found this problem. Without it, Zod continued to the route check after a misspelled time, and the user got an error that did not say where the mistake was.

### `nightTrain.js`

A night train has a time on the next day, **or** leaves its origin from 20:00 up to, but not including, 05:00. Result: 32 night trains, 90 day trains.

The rule is a **pure function**: no database, no clock. So its tests are fast and can check the exact edges: 19:59, 20:00, 04:59 and 05:00.

### `prisma.js` and `loadEnv.js`

- `createPrismaClient(databaseUrl)` takes the address as a parameter. The seed gives it the development database and the tests give it the test database. Nothing connects by accident.
- `loadEnv()` uses `process.loadEnvFile`, which is built into Node, so we did not add the `dotenv` package. Settings that already exist win over the file. CI depends on this, because it has no `.env` file.

## 6. Beginner vs industrial

The first 12 seed tests pass with both versions. The last 3 tests **fail** with the beginner version; I ran them to check.

| Question | Beginner (snapshot lines) | Industrial (real lines) | Why it matters |
|---|---|---|---|
| Is the file checked first? | No | Service 84, validator 129-139 | A wrong station code should give a clear message and write nothing. |
| What if it fails halfway? | Saved rows stay (10-63) | Everything is undone (service 88-107) | A half-loaded timetable looks correct but gives wrong search results. |
| A stop was removed from the file? | The seed fails, or the old last stop stays (49-62) | The train's stops are replaced (service 53-71) | Moving stops one by one can break "same station only once". |
| How many commands for the stops? | 1,669, one per stop | 1 to read; 2 more only if something changed | An online database needs time for every command. |
| Where are the Prisma calls? | In the service | In the repositories | Each layer has one job (CLAUDE.md section 8). |

**Pattern used: Repository.** The problem: services should contain rules, not database details. Good: one place for the queries, and they can share a transaction. Bad: more files. Simpler alternative: call Prisma in the service, which is fine for a very small app.

**Alternative for stops:** upsert each stop and delete the extra ones. It keeps the ids of changed stops, but needs 1,669 commands. No other table points to a stop's id, so replacing them is safe.

## 7. The commands

Run them in `backend/`.

| Command | What it does |
|---|---|
| `npm run db:generate` | Makes the JavaScript client from the schema. Run it after `npm ci` and after a schema change. |
| `npm run db:migrate` | Development only: turns a schema change into a new migration and applies it. |
| `npx prisma migrate deploy` | Only applies existing migrations. For CI and, later, the live site. |
| `npm run db:seed` | Loads the stations and trains. Safe to run again. |
| `npm run test:unit` | Fast tests, no database. |
| `npm test` | All tests. **Empties the tables of `etrain_test`**, never `etrain_dev`. |

**Why `--createdb` for `etrain_app`?** `migrate dev` makes a temporary "shadow" database, runs all migrations in it to check them, and deletes it.

## 8. Tests

| File | What it proves |
|---|---|
| `tests/unit/stopTime.test.js` | Good times become the right numbers; `24:00`, `7:00`, `12:30+2` are refused |
| `tests/unit/nightTrain.test.js` | The exact edges of BR-16 |
| `tests/unit/referenceData.validator.test.js` | The real files are valid; each of 15 mistakes is refused |
| `tests/unit/testDatabase.test.js` | The tests refuse any database whose name does not end in `_test` |
| `tests/integration/seedReferenceData.test.js` | The seed with a real PostgreSQL |

### The integration test

- **Setup:** `tests/helpers/migrateTestDatabase.js` runs once before the group and creates missing tables in `etrain_test`. Then `beforeAll` empties the tables and runs the seed. No mocks: a fake database cannot prove that a real one refuses duplicates.
- **Lines 46-56:** 225, 122 and 1,669 rows; 32 night trains.
- **Lines 58-64 (idempotent):** read all rows, seed again, read again. Even the ids must be the same.
- **Lines 66-78:** the organizer's override stays after a new seed.
- **Lines 80-120:** spot checks: trains 701, 799 (zero-minute leg) and 747 (across midnight).
- **Lines 122-172:** a removed stop, a bad file, and a failure halfway. For the last one, `km: 3_000_000_000` passes our checks but does not fit in a PostgreSQL integer. The database refuses it near the end, and the test checks that the first change was undone.
- **Lines 174-225:** the database itself refuses duplicates (`P2002`) and deleting a used station (`P2003`).

**Arrange-Act-Assert** in lines 58-64: arrange = `before`, act = seed again, assert = same rows.

### Real results (2026-12-14)

```
npm test                         62 passed (47 without a database, 15 with etrain_test)
npm run lint / format:check      no problems
npm audit --audit-level=high     passes (18 moderate warnings, all from Jest)
frontend                         11 passed, build OK
e2e                              2 passed
```

I also ran the backend CI steps in a clean copy of the project, with `etrain_test` as the database: all passed. GitHub itself runs them after your push.

**Mutation checks** (break the code on purpose, then restore it). Each one made tests fail:

| Change | Failed tests |
|---|---|
| 20:00 not counted as night | 2 |
| 05:00 counted as night | 2 |
| One shared day offset | 2 |
| No transaction | 1 |
| Always rewrite the stops | 1 |

## 9. CI changes (`ci.yml`)

- **Lines 28-44, `services: postgres`:** GitHub starts an empty PostgreSQL 16 next to the job. The health check waits until it answers.
- **Lines 45-47, `env`:** the two addresses. The password is visible on purpose: that database lives a few minutes and holds only public timetable data. Your real password is only in `.env`.
- **Lines 63-65:** make the Prisma client, because it is not in Git.
- **Lines 73-79:** create the tables, then run the real seed command.

## 10. Packages

| Package | Why |
|---|---|
| `@prisma/client` 7.10.1 | The database client the app uses |
| `@prisma/adapter-pg` 7.10.1 | Connects Prisma 7 to PostgreSQL. It brings `pg` with it, so we did not add `pg` ourselves. |
| `prisma` 7.10.1 (development) | The commands `generate`, `migrate` and `db seed` |
| `zod` 4 | Checks data |

**`overrides` in `package.json`:** Prisma brings `effect` 3.20.0, which has a known high-severity problem. We force the fixed 3.22.6. When Prisma ships a fixed version, we remove this setting.

The Prisma packages have exact versions because they must always match each other.

## 11. Security notes

- `.env` is in `.gitignore`. Never commit it or paste it anywhere.
- The app uses `etrain_app`, not `postgres`. If someone steals this login, they do not control the whole server.
- Error messages of the test guard never contain the address, because it includes the password.

## 12. Check it yourself

1. In `backend/`, run `npm run db:seed` twice. Both times you should see the same three numbers.
2. Run `npx prisma studio`. It opens the tables in your browser. Open `Train` and find 747. Press Ctrl+C in the terminal to stop it.
3. Run `npm test`.
4. Question for you: why is `arriveMin` of the first stop `null` and not `0`?
