# Task 35: load test and security test (P9 part 2)

Date: 2026-12-17. Requirements: R16.5, R2.6. Results: [P9-load-and-security-report.md](../../qa/P9-load-and-security-report.md). Decisions: AD-103 to AD-105.

There is no beginner version here: tests get one version, and the three fixes are only a few lines.

## 1. What is a load test?

A normal test asks: "is the answer right?" A load test asks: "is it still right, and fast, when 30 people come together?"

**k6** plays these people. One invented person is a **virtual user (VU)**.

Why p95 and not the average? Example: 95 people wait 0.1 seconds, and 5 people wait 10 seconds. The average is 0.6 seconds and looks good. But 5 people are angry. p95 looks at the slow ones.

## 2. The program around it (`backend/tests/load/runLoadTest.js`)

| Line | Function | What it does |
|---|---|---|
| 54 | `findK6` | `K6_PATH`, or `D:\tools\k6\k6.exe`, or the installed one |
| 60 | `prepareData` | fills the test database: 122 trains, 2 days, 61 users |
| 110 | `startServer` | the real app with its limits; only this PC can reach it |
| 136 | `runK6` | starts k6. Its exit code is 0 when all targets are kept |
| 159 | `countSales` | looks for two tickets with the same seat on the same part of the way |
| 179 | `main` | all steps, and at the end it empties the test database |

**Why does `countSales` look at the tickets, and not at `SeatReservation`?** The database refuses a second row there, so we would always see 0. A good check must be able to fail.

**Why can it never empty your real database?** `createTestClient()` refuses every database whose name does not end in `_test`.

## 3. The k6 file (`backend/tests/load/loadTest.k6.js`)

k6 is not Node. It knows `import`, but not `require`. So the name ends in `.k6.js`, and ESLint has an own rule for it.

| Line | What it does |
|---|---|
| 29 to 57 | three **scenarios**: search, own seats, same seat |
| 59 to 71 | the targets (**thresholds**) |
| 98 | `setup` logs all users in, each with an own address |
| 126 | `warmUp` does one hold and some searches, so the server has open connections |
| 150 | `search`: look, read for 1 to 2 seconds, look again |
| 173 | `holdOwnSeat`: everybody takes other seats |
| 185 | `raceForSeat`: all wait for the same clock time, then all want one seat |

**Example of the race:** at 12:00:04.000, 30 people click seat KA-1. One gets 201 (yours), 29 get 409 (somebody else has it). `race_winners` must be exactly 4 after 4 rounds.

## 4. The slow hold: how I found the reason

1. The test failed: p95 was 1.6 seconds.
2. I looked at **every single request**, not only at the summary. Only the first 30 were slow, and all 30 took the same time.
3. First idea: "the program is cold". I did a warm-up. **Still slow, so the idea was wrong.**
4. In the race, only round 1 was slow. There was a quiet time before it. So something stops in quiet times.
5. I measured only the connections: the first 10 took up to 0.4 seconds, the next 10 took 0.004.

The reason: the driver `pg` closes a connection after 10 unused seconds. Opening one again means: new connection, password check, new process in PostgreSQL.

The fix is in `backend/src/lib/prisma.js`, lines 9 and 37. Alternative: open all connections at the start and never close them. But database companies close quiet connections themselves, and then the app gets errors.

## 5. The security test (`backend/tests/api/allRoutes.test.js`)

It has a list of every address, and who may use it. Then it attacks:

| Line | Attack |
|---|---|
| 197 | all private addresses without a login |
| 207 | false tokens: no signature, another secret, too old, another user inside |
| 232 | every staff page with every wrong role |
| 244 | the ticket of somebody else (**IDOR**). It also looks into the database: did something change? |
| 283 | strange numbers in the address |
| 293 | strange content |
| 313 | the period of 10,000 years |

**When you add a new address, add it to this list.**

## 6. The two fixes

**The TTE** (`tte.service.js`, line 83, used in 153 and 235). The page showed only running trains. But the page is not a protection: anybody with a login can write another number into the address. So the server must check every rule again.

**The 10,000 years** (`extraCoaches.js`, line 14). Before:

```js
listDates(firstDate, lastDate).length <= maxDays; // makes 3.6 million dates first
```

After:

```js
countDates(firstDate, lastDate) <= maxDays; // one subtraction
```

Node does one thing at a time. While it made the list, nobody got an answer.

## 7. Try it

Stop other tests first, then in `backend/`:

```powershell
npm run test:load
```

It takes about 5 minutes. Only the seats (about 2 minutes): `npm run test:load -- seats`. Only the search: `npm run test:load -- search`. The last line must be "Load test PASSED."
