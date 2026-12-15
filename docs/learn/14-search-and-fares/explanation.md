# P3 subtask 1: Search, fares and train info (backend)

Branch: `feature/search-and-fares`. Requirements: R2.5 to R2.8, R6.3, R7.1 to R7.7 (the rules), R9, R14, R15.2, R18.4, R20. Rules: BR-12, BR-17 to BR-20, BR-23, BR-24, BR-30, BR-32.

## 1. The idea

A visitor asks: "Which trains go from Feni to Laksam on 15 December?" The backend answers with the trains, the times, the fare and the free seats of every class.

| Address | Answer |
|---|---|
| `GET /api/stations` | All stations, in English and Bangla |
| `GET /api/coach-classes` | The 8 classes with a short description |
| `GET /api/trains`, `GET /api/trains/701` | All trains; the timetable and route of one train |
| `GET /api/trips?from=FNN&to=LKS&date=2026-12-20` | The search |

Nobody needs a login for these.

## 2. New words

| Word | Meaning |
|---|---|
| Pure function | The same input always gives the same output. It uses no database and no clock |
| Paisa | 1 taka = 100 paisa. We calculate only with whole paisa |
| Quota | The seats that belong to one station until 48 hours before the departure |
| N+1 queries | One query for a list, and then one more query for each item. Slow |
| Cache | A fast copy of an answer. Ours is in Redis |
| TTL | "Time to live": after this time, the copy is deleted |

## 3. Files

| File | What it does |
|---|---|
| `backend/src/config/business.js` | Rates, 60%, 20 taka, 10 days, 48 hours, 30 minutes, 65%, cache times |
| `backend/src/domain/fare.js` | The price of one ticket |
| `backend/src/domain/salesWindow.js` | Is the ticket on sale at this moment? |
| `backend/src/domain/quota.js` | Divides the seats between the stations |
| `backend/src/services/tripSearch.service.js` | The search |
| `backend/src/services/trainInfo.service.js` | Stations and timetables |
| `backend/src/repositories/trip.repository.js` | The two queries of the search |
| `backend/src/lib/cache.js`, `redisCacheStore.js` | The cache |
| `backend/src/lib/withTimeout.js` | Moved out of `rateLimiter.js`, because the cache needs it too |
| `backend/src/routes/travel.routes.js` and its controller and validator | The addresses above |

`toDepartureMoment` in `serviceDate.js` is now `toMoment`, because it also calculates arrivals. No new packages.

## 4. The fare (`fare.js`, lines 33 to 50)

Train 801 from Feni to Laksam, class SHOVAN:

1. The journey is 39 km, but the whole route is 298 km. 60% of it is 178.8 km, so the passenger pays for 178.8 km.
2. 178.8 × 1.35 = 241.38 taka. Rounded up: 242.
3. Plus 20 taka service charge: **262 taka**.

### Why no decimals

```js
180 * 1.35            // 243.00000000000003
Math.ceil(180 * 1.35) // 244, but 243 is right
```

A computer cannot store 1.35 exactly. The beginner version made this mistake for 23 journeys in our timetable, for example train 801 from Laksam to Dhaka. One taka too much, and nobody would notice. The final version uses 135 paisa and divides only once, at the end.

## 5. Sales times and quotas

`getSalesPhase` gives one of four words:

| Phase | When | What the search shows |
|---|---|---|
| `NOT_OPEN` | Before 00:00 of the day that is 10 days earlier | 0 free seats |
| `QUOTA` | From then until 48 hours before | Seats of this station, only for journeys to the last station |
| `OPEN` | Less than 48 hours before | All free seats |
| `CLOSED` | 30 minutes or less before the train leaves this station | 0 free seats |

The 48 hours count from the **origin** of the train. The first day and the last 30 minutes count from the **passenger's station**. The start was changed on 2026-12-15: see `docs/learn/15-search-pages/explanation.md`, section 11.

`calculateQuotas` (lines 14 to 30) gives more seats to stations that are farther from the end. Example with 30 seats and stops at 0, 50, 80 and 100 km: the first station has 100 km left, the second 50 km, and the third is after 65% and gets nothing. So 30 seats become 20, 10, 0, 0.

Seats that are left over from rounding go to the origin.

## 6. The search, step by step

Search from Feni to Dhaka on 15 December:

1. `validate` checks the form of the input, `checkSearch` (35) the date and the stations.
2. `loadJourneys` (56) asks for the trips of the 15th **and the 14th**. WHY: train 741 leaves Chattogram on the 14th at 23:30 and Feni on the 15th at 00:52.
3. It removes trains in the other direction (Dhaka before Feni) and trains that leave Feni on another date.
4. One more query adds up the seats of every class.
5. This result goes into the cache for 30 seconds.
6. `toSearchResult` (124) adds the fares and the free seats, with the time of **this** request.

### Why the free seats are not in the cache

Step 6 depends on the clock. If we saved it, a train could still look open up to 30 seconds after the sale has closed. So we save only what does not change with the time.

### When Redis is down

`getOrLoad` (34) waits at most 1 second, writes a warning, and asks the database. The user sees no error.

## 7. Beginner and final version

| | Beginner | Final |
|---|---|---|
| Fare | Decimal numbers, 23 journeys wrong | Whole paisa, all right |
| Unknown class | Gives `NaN` as the price | Stops with a clear error |
| Search queries | About 4 for each train of two days | 2 for all trains |
| Time with all 122 trains | about 450 ms | about 40 ms |
| Cache | None | 30 seconds |
| Rules | Numbers inside the code | In `config/business.js` |
| Structure | One function with about 110 lines | Small functions with one job each |

`salesWindow.js` and `quota.js` have only one version, because the simple one is already the good one.

## 8. Tests

- **`fare.test.js`** compares every journey of every train in every class with a second calculation in `BigInt` (whole numbers of any size). This test found the 23 wrong fares.
- **`salesWindow.test.js`** checks 1 millisecond before a limit and exactly at the limit. Most mistakes with limits are there.
- **`quota.test.js`** proves for all 122 trains that no seat is lost.
- **`travel.test.js`** uses five real trains and a fixed clock: Monday, 14 December 2026, 12:00.
- **`cache.test.js`** breaks the cache in four ways. The answer must still be right.

## 9. Results

| Check | Result |
|---|---|
| `npm test` in `backend/` | 498 passed, 10 skipped (they need a real Redis) |
| `npm run test:redis` | 18 passed on Upstash |
| ESLint and Prettier | No problems |
| 10 bugs planted on purpose | All 10 caught |

## 10. What is not finished

- There are no pages yet. They come in subtask 2.
- There are no bookings yet, so free seats are the full number or the quota. P4 subtracts the booked seats.
- `npm run db:trips` must still be started by hand. The daily job comes in P4.

## 11. Try it yourself

Restart the backend and run `npm run db:trips` once. Then open these in the browser, with a date of tomorrow:

- <http://localhost:3000/api/trains/741>
- `http://localhost:3000/api/trips?from=FNN&to=LKS&date=2026-12-16`
- The same with a date in 6 days. All free seats are 0, because only journeys to the last station are on sale.

## Questions for you

1. Why does the search look at the trips of the day before?
2. Why are the free seats not saved in the cache?
3. Why does a train without free seats stay in the list?
