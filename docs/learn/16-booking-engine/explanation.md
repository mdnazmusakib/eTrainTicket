# P4 part 1: The booking engine (backend)

Branch: `feature/seat-booking`. Requirements: R2.2, R2.6, R2.7, R3.2 to R3.5, R4, R5.1 to R5.4, R7.1, R7.2, R7.5 to R7.8, R8.1 to R8.3, R9.5, R14.2, R14.3, R15.2, R16.4, R18.3. Rules: BR-08, BR-09, BR-13, BR-30, BR-31, BR-35, BR-37.

## 1. The idea

You choose seats and click "Continue". From that moment, the seats are yours for 8 minutes. Nobody else can take them. When you start the payment, you get 2 more minutes, once (corrected on 2026-12-15). If you do not pay, the seats are free again.

The hard part: 10 people can click on the same seat in the same millisecond. Exactly one of them may get it.

| Address | What it does |
|---|---|
| `GET /api/trips/:tripId/seat-map?from=CGP&to=DAC&class=SHOVAN` | All seats, and which ones are taken |
| `POST /api/bookings` | Holds 1 to 4 seats for 8 minutes |
| `POST /api/bookings/:id/payments` | Starts the payment: 2 more minutes |
| `POST /api/bookings/:id/release` | Gives the seats back |
| `GET /api/bookings`, `GET /api/bookings/:id` | My bookings, and how many tickets I can still buy today |

All of them need a login. Holding seats also needs a verified email. Since this task, the search (`GET /api/trips`) needs a login too.

## 2. New words

| Word | Meaning |
|---|---|
| Race condition | The result depends on who is a little faster. Often right, sometimes wrong |
| Transaction | Several database steps that count as one: all or none |
| Row lock (`FOR UPDATE`) | "I am working with this row." The next request waits |
| Deadlock | A waits for B, and B waits for A. Nobody can go on |
| Segment | The way between two stops. One seat can have different passengers on different segments |
| Counter | A number in the database, for example "tickets of this person today" |
| State machine | A table that says which status may follow which |
| Job | Work that starts by itself at fixed times |

## 3. Why the beginner version is wrong

The snapshot is `beginner/booking.service.beginner.js`. It first checks, and then saves:

```
Rahim: is seat 12 free?  -> yes
Karim: is seat 12 free?  -> yes      (Rahim has not saved yet)
Rahim: save              -> ok
Karim: save              -> ok       two people, one seat
```

It passes all 46 normal tests. But with 10 users at the same moment, **all 10 got the same seat**. One user got 6 tickets instead of 4. A station with 3 berths sold 6.

That is the most important lesson here: a test with one user after the other can never find this mistake. `bookingRaces.test.js` sends the requests together, and finds it.

## 4. Files

| File (in `backend/`) | What it does |
|---|---|
| `prisma/migrations/20261215061710_add_bookings` | 5 new tables and their rules |
| `src/domain/journey.js` | Times and segments of a journey |
| `src/domain/bookingStateMachine.js` | The allowed changes of a booking |
| `src/services/booking.service.js` | Hold, list, show |
| `src/services/bookingLifecycle.service.js` | Every change of the status: payment, release, end of time |
| `src/services/seatAvailability.service.js` | Counts free seats, for the search and the seat map |
| `src/services/seatMap.service.js` | The seat map |
| `src/repositories/booking.repository.js` | The SQL and Prisma queries for bookings |
| `src/repositories/ticketCounter.repository.js` | The two counters: tickets per day, seats per station |
| `src/lib/seatLock.js`, `src/lib/redisLockStore.js` | The short lock in Redis |
| `src/jobs/index.js` | The two jobs |

On the website: `HomePage.jsx`, `AppRoutes.jsx`, `guards.jsx`, `SearchForm.jsx`, `SearchPage.jsx`, `RecentSearches.jsx` and `savedSearches.js`, only for the login rule.

New package: **`node-cron`**. It starts the jobs at fixed times. Alternative: `setInterval`, but it knows no "every day at 03:00".

## 5. The tables

| Table | One row is | Rule in the database |
|---|---|---|
| `Booking` | One booking: who, which trip, from, to, status, end of the time | "From" comes before "to" |
| `BookingSeat` | One ticket with its price | Price and seat number are above 0 |
| `SeatReservation` | One seat on one segment | **The primary key: coach + seat + segment** |
| `DailyTicketCount` | Tickets of one NID on one day | Between 0 and 4 |
| `QuotaAllocation` | Used seats of one station | Never more than the quota |

`SeatReservation` is the real protection. Example with seat 12 in coach KA:

```
Stops:      Chattogram -- Feni -- Laksam -- ... -- Dhaka
Segments:             0        1         2  ...

Rahim, Chattogram to Laksam:  (KA, 12, 0)  (KA, 12, 1)
Karim, Laksam to Dhaka:       (KA, 12, 2)  ...               fine, no row is the same
Salma, Feni to Laksam:        (KA, 12, 1)                    refused by the database
```

A primary key can exist only once. So even if all our JavaScript was wrong, PostgreSQL would not save the second row.

## 6. One hold, step by step

`hold` in `booking.service.js`, line 278:

1. `planHold` (117) reads the trip and checks what other users cannot change: the stations, the seat numbers, and with `checkSale` (92) whether the sale is open. It also calculates the price. WHY before the transaction: locks should be short.
2. `withLock` (`seatLock.js`, 40) locks the seats in Redis for at most 5 seconds. Somebody else is faster? Then 409 at once, without any work for the database.
3. `expireOverdue` ends old holds of this trip and of this user.
4. `saveHold` (208) is the transaction:
   - `lockUser`: only one hold of this user at a time. Then: does this user hold seats on another trip?
   - `lockCoaches`: only one hold in this coach at a time
   - `checkSeatsAreFree` (164)
   - `addTickets`: at most 4 per day
   - `takeStationSeats` (181), only until 48 hours before the departure
   - `insertBooking`
5. If any step fails, the transaction takes back all steps before it.

### Why lock the user

A hold on train 701 and a hold on train 741 have nothing in common: other seats, other coaches. Without a lock on the user, each one would look for the other, find nothing, and both would be saved.

### Why `ORDER BY id` in `lockCoaches` (line 59)

Rahim chooses coaches KA and KHA. Karim chooses KHA and KA. If each one locked the first coach of his own list, Rahim would wait for KHA and Karim for KA: a deadlock. With one fixed order, the second one simply waits for the first.

### The counter (`ticketCounter.repository.js`, line 25)

```sql
INSERT ... ON CONFLICT DO UPDATE SET count = count + 2 WHERE count + 2 <= 4
```

Checking and adding are one step. No other request can come in between. The answer "0 rows changed" means: too many tickets.

## 7. The status of a booking

`bookingStateMachine.js`, line 9, is a small table. Everything that is not in it throws an error.

| From | To | When |
|---|---|---|
| HELD | PENDING_PAYMENT | The payment starts. Only now the end moves 2 minutes later |
| HELD, PENDING_PAYMENT | EXPIRED | The time is over |
| HELD, PENDING_PAYMENT | CANCELLED | The user gives the seats back |
| PENDING_PAYMENT | CONFIRMED or HELD | Comes with the payment (P5) |

`transition` (`bookingLifecycle.service.js`, 59) is the only function that changes the status. It also gives back the seats, the daily tickets and the quota, in the same transaction. If every function did this by itself, one of them would forget something one day.

**The time can end twice at once.** The job finds an old hold, and in the same moment the user starts the payment. So `expireOne` (140) locks the booking and then asks **again**: is the time really over?

## 8. Two jobs

| Job | When | Why |
|---|---|---|
| End old holds | Every minute | Seats become free |
| Create trips | 03:00 every night | The new 12th day |

Both also run when the server starts, because it may have been off at 03:00. They start only in `server.js`. Tests build the app with `app.js`, so a test never starts a job.

Nobody has to wait for the next minute: every hold and every seat map first ends the old holds of its trip.

## 9. Seat map and free seats

The seat map sends only the taken seats, for example `{ "1": "MINE", "2": "IN_PROGRESS", "3": "BOOKED" }`. A seat that is missing there is free. It never says who the other person is.

The search and the seat map use the same function (`addFreeSeats`, 53), so they cannot show different numbers. It needs two queries for all trains together. The cache keeps only the list of trains. Free seats are counted new for each request.

## 10. Login for the search

- The backend answers 401 without a login. This is the real protection.
- On the website, `/search` sends a guest to the login. After it, the same search opens again, because `guards.jsx` remembers the address **with** the part after the "?".
- The home page shows a guest the button "Log in to search".
- The old list of searches in the browser is removed. The list in the account stays.

## 11. Beginner and industrial version

| | Beginner | Industrial |
|---|---|---|
| 10 users, 1 seat | 10 winners | 1 winner |
| Limit of 4 tickets | 6 were possible | Never more than 4 |
| Error in the middle | Half-saved data is possible | All steps or none |
| Who protects the seat | Our code | The database. Redis only helps |
| Status changes | Written in each function | One function and one table |
| Old holds | Ignored in every query | Ended, and everything is given back |
| Structure | One file | Services, repositories, rules and lock are separate |

Simpler alternative: one lock for the whole trip. It is safe too, but then everybody who wants a seat on this train waits in one line.

Security: the price always comes from the server. A request with its own price is refused. The booking of another user answers 404, as if it did not exist.

## 12. Tests

| File | What it proves |
|---|---|
| `tests/api/booking.test.js` | Normal use and every refusal. Time is a variable, so nobody waits 8 minutes |
| `tests/api/bookingRaces.test.js` | Requests at the same moment. Each test runs twice: with the lock and without Redis |
| `tests/api/seatMap.test.js` | Colours and free seats, also with a real cache |
| `tests/integration/bookingRules.test.js` | The rules of the tables, and the counters compared with the real tickets |
| `tests/integration/lockStore.test.js` | The lock, in memory and in a real Redis |
| `tests/unit/` (4 files) | State table, journey, lock, jobs |

How a race test works: `Promise.all` sends 10 requests without waiting for an answer. Then the test counts: one answer 201, nine answers 409, and one row in the database.

## 13. Results

| Check | Result |
|---|---|
| Backend tests for this task, file by file | 177 passed: bookings 46, races 10, seat map 16, table rules 14, trip creation 17, search and train info 38, unit tests 17, lock in memory 3, last searches 9, cache 7 |
| `npm run test:redis` | 25 passed on the real Redis |
| Website tests (`npm test` in `frontend/`) | 122 passed |
| Browser tests | All 11 passed, but not in one run: 9 at first. The 2 others needed an exact link name, because the home page now has a second link that begins with "Log in" |
| ESLint and Prettier | No problems |
| 14 bugs planted on purpose | All 14 caught |
| All backend tests together | Not run on the PC. GitHub runs them after the push |

## 14. What is not finished

- The pages for the seat map and the countdown come in part 2. The search page still shows an empty coach.
- Standing tickets and counter tickets do not exist yet. The limit of 4 is ready for them.
- The payment comes in P5. Until then, a booking can never become CONFIRMED in the real app.

## 15. Try it yourself

1. Run `npm run db:migrate` and `npm start` in `backend/`, and `npm run dev` in `frontend/`.
2. Open <http://localhost:5173> without a login. You see the button "Log in to search".
3. Open a search address without a login. After the login, you come back to this search.

## Questions for you

1. Why do all 46 normal tests pass with the beginner version?
2. What happens to a hold when Redis is down?
3. Why can Karim buy seat 12 from Laksam to Dhaka, when Rahim has it from Chattogram to Laksam?
