# Task 31: standing tickets (P8 part 4)

Date: 2026-12-16. Requirements: R8.4, R9.6, R12.1 to R12.3, and the standing part of R1.9, R4.1, R4.2 and R4.3. Rules: BR-08, BR-21, BR-23, BR-32.

## 1. What it does

A standing ticket is cheap. The passenger is in a SHOVAN coach, but has no seat.

| | Website | Counter |
|---|---|---|
| Page | `/trips/:id/standing` | `/counter/trips/:id/standing` |
| API | `POST /api/bookings/standing` | `POST /api/counter/sales/standing` |
| Price | 80 to 140 taka | 60 to 120 taka |
| Starts | 00:00 on the day before the journey | the same |
| Ends | 30 minutes before the train leaves the station | when the train leaves the station |

## 2. The price (`domain/fare.js`, line 67)

Take half of the SHOVAN fare and round it up. Below 60, it becomes 60. Above 120, it becomes 120. Online, 20 taka come on top.

**Example:** train 701, Chattogram to Dhaka. The seat costs 351. Half is 175.5, so 176. The maximum is 120. Online: 140.

## 3. Counting people on parts of the route

A seat has a name: KA-12. The key (coach, seat, part of the route) makes a second sale impossible. A standing place has no name, so we need a number. The table `StandingCount` has one row for each **coach and part of the route**.

**Example:** coach KA, four stations, so three parts.

| Who | Chattogram → Feni | Feni → Laksam | Laksam → Dhaka |
|---|---|---|---|
| 4 people to Dhaka | 4 | 4 | 4 |
| 1 person to Laksam | 5 | 5 | 4 |

A new passenger to Dhaka from Chattogram is refused: two parts are full. A new passenger from Laksam to Dhaka gets a place.

So for a journey, the **fullest** part counts, not the sum.

## 4. The three guards

| Rule | Guard in the database | Answer |
|---|---|---|
| 5 in a coach | `StandingCount_used_check`: 0 to 5 | 409 `STANDING_FULL` |
| One for each person on a train | the key (`tripId`, `nid`) of `StandingPassenger` | 409 `STANDING_TWICE` |
| 4 tickets a day | `DailyTicketCount`, the same row as for seats | 409 `DAILY_LIMIT` |

Also, `Booking_isStanding_check` refuses a standing ticket in another class or in an XTRA coach.

## 5. `repositories/standing.repository.js`

| Line | Function | What it does |
|---|---|---|
| 20 | `findStandingCoaches` | one question for many trains: how full is each SHOVAN coach? The search and the sale use it |
| 52 | `takePlace` | adds 1 on each part of the journey |
| 71 | `returnPlace` | takes 1 away again |
| 97 | `addPassenger` | writes "this person has one". False when the row is there already |
| 110 | `removePassenger` | deletes this row |

**`takePlace`, step by step:**

```sql
INSERT INTO "StandingCount" ... SELECT coach, segment, 1
FROM generate_series(0, 8) AS segment
ON CONFLICT DO UPDATE SET used = used + 1 WHERE used < 5
```

1. `generate_series(0, 8)` makes the numbers 0 to 8: one row for each part of the route.
2. When a part has no row yet, it gets the number 1.
3. When it has a row, the number goes up by 1, but only below 5.
4. PostgreSQL says how many rows have changed. 9 parts and 9 rows: the place is ours. 9 parts and 8 rows: one part is full. Then the code throws an error, and the transaction takes everything back.

**Why one question for "check" and "add":** between two questions, another person could take the last place.

## 6. `services/seatSale.service.js`

The website and the counter already share this service (task 30). So the standing ticket is there too, and both have the same rules.

| Line | Function | What is new |
|---|---|---|
| 90 | `checkSale` | asks for the time of standing tickets |
| 245 | `countForBuyer` | the limit of 4, now used by seats and by standing tickets |
| 266 | `takeStandingPlace` | the whole way to a place |
| 304 | `takeSeats` | goes to `takeStandingPlace` when nobody has chosen a seat |
| 390 | `withSeatLock` | no Redis lock for standing: nobody has chosen a place |

**`takeStandingPlace` in order:** lock the SHOVAN coaches (line 270), read how full they are, choose the emptiest one, count the ticket for the day, take the place, write the person. Every "no" is an error, and an error takes back all steps before it.

**What is the lock for?** The counter alone already stops the 6th person. But without the lock, 10 people at the same moment all see "coach KA is empty" and all choose KA. 5 of them hear "full", although KHA is empty. With the lock, they choose one after the other. The test "nobody is refused while the next coach has free places" proves it.

**Simpler alternative:** no lock, and tell the user to try again. It is less work for the database, but the answer "full" is wrong then.

## 7. Giving the place back (`bookingLifecycle.service.js`, line 40)

There are five ways: the user releases, the 8 minutes are over, the passenger cancels, the counter cancels, the railway cancels the train. All of them already go through one function, `giveBack`. I added the standing place there **once**, and all five ways work.

When money comes too late (BR-15), `takeStandingAgain` (line 71) tries to get the place in the same coach again. If it is gone, all the money goes back.

## 8. The website

- `StandingPage.jsx` is one page for passengers and for the counter. `useSalesArea` (task 30) says who uses it.
- It says in a big box that there is no seat, **before** the payment.
- The seat page and the standing page need the same parts. They moved into own files: `ContinueBar.jsx`, `SaleNotes.jsx` and `useTripLink.js`.
- `TripCard.jsx` (line 108) shows the link only while standing tickets are sold.

## 9. Beginner and industrial

The beginner version is in `beginner/standing.repository.beginner.js`. It has no own tables and counts the bookings each time. With it, 11 of the 34 API tests failed.

| | Beginner | Industrial |
|---|---|---|
| How full is the coach? | counts bookings, one question for each part | one question for all trains |
| 10 people, 5 places | all 10 can get one | exactly 5 |
| One person, online and counter at the same moment | can get two | gets one |
| 13 and 17 digits of an NID | two people | one person |
| A bug in our code | a 6th person is possible | the database refuses |
| Cost | easy, no new table | two tables that must fit to the bookings |

Some of the 11 tests failed only because they read the two new tables, which the beginner version does not fill. The four faults in the table are real.

## 10. Tests

| File | What it checks |
|---|---|
| `tests/unit/standing.test.js` | the time of the sale to the second, the choice of the coach |
| `tests/unit/fare.test.js` | minimum, maximum, holiday train, counter |
| `tests/api/standing.test.js` | 35 tests with the real database: price, time, 5 in a coach, one for each person, giving back, late money |
| `StandingPage.test.jsx` | the page for passengers and for the counter, and the link in the search |
| `e2e/tests/standing.spec.js` | a real browser at 375 px: buy online, be refused at the counter, check the ticket |

**How a test finds a bug:** I planted 8 bugs in a copy of the code, for example "6 in a coach" and "does not count for the 4 tickets". The tests found all 8.

## 11. Performance and security

- The search needs only one more question, for all trains together.
- The sale locks the SHOVAN coaches of one trip for some milliseconds. People who buy SHOVAN seats on the same trip wait for this time too.
- The user sends no price and no coach. The server decides both.
- The NID is only in `StandingPassenger` while the ticket is active.
