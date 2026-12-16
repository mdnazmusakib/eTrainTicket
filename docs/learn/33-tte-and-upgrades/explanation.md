# Task 33: TTE pages and the change from standing to a seat (P8 part 5)

Date: 2026-12-17. Requirements: R1.10, R1.11, R1.12, R8.5, R8.6, and a part of DB5. Rules: BR-07, BR-22, BR-26, and the section "TTE and the change to a seat" in `BUSINESS_RULES.md`.

## 1. What it does

The TTE is the person who checks the tickets on the train. A standing passenger can get a free seat for 50 taka while the train is running.

**Example:** train 703, Chattogram to Dhaka. Rahim stands in coach KA.

1. At 15:00 the TTE presses "The train has left Chattogram". Now `Trip.currentStopIndex` is 0.
2. The server looks for a seat that is free from Chattogram to Dhaka. There is none, so Rahim gets no message.
3. At 16:20 the TTE presses "Arrived at Feni". The passenger of KA-12 gets off there. Nobody has KA-12 from Feni to Dhaka.
4. Rahim gets an email and an SMS with a link.
5. He opens the link and clicks "Take this seat for 50". KA-12 is his for 5 minutes.
6. He pays. His ticket says "KA-12" now. The PNR is the same.

Or he gives 50 taka to the TTE, and the TTE presses "Give seat KA-12 for 50".

## 2. Where is the train? (`domain/upgrade.js`)

We have no GPS. So the TTE tells us with a button. One number is enough: the index of the last stop.

| Line | Function | What it does |
|---|---|---|
| 11 | `isOnTrain` | true from the station where the passenger gets on, until the stop before the last one |
| 27 | `getPlannedTime` | the time in the timetable. Before it, the button is closed |
| 43 | `getNextStop` | only the next stop can be pressed, so nobody skips one |
| 63 | `getTimetablePosition` | where the train should be now. Only information |

These functions know no database. So they are easy to test and to read.

## 3. A free seat (`repositories/upgrade.repository.js`, line 41)

```sql
SELECT ... FROM "Coach" coach
CROSS JOIN generate_series(1, coach."seatCount") AS seat
WHERE ... AND NOT EXISTS (a reservation of this seat on this part of the route)
ORDER BY coach.id <> ownCoachId, coach.position, seat
LIMIT 1
```

1. `CROSS JOIN generate_series` makes one row for each seat number. We have no table with seats (AD-05).
2. `NOT EXISTS` keeps only the seats without a reservation **from the train to the destination**.
3. `ORDER BY coach.id <> ownCoachId`: false comes before true. So the own coach comes first.

**A seat can be free now, but not for you.** Somebody may get on later and have this seat from there. Then it is free only for short journeys.

## 4. One seat, two people (`services/seatUpgrade.service.js`)

| Line | Function | What it does |
|---|---|---|
| 62 | `lockStanding` | locks the booking and the trip, and checks: paid, standing, on the train now |
| 113 | `takeSeat` | locks the coaches, finds a seat, and reserves it |
| 160 | `finish` | the money is here: new seat in the ticket, old standing place free, email |
| 196 | `takeSeatAgain` | late money: is the same seat still free? |
| 225 | `confirm` | called when an online payment arrives |
| 261 | `expireOverdue` | ends the holds after 5 minutes. A job calls it every minute |
| 298 | `hold` | the click "Take this seat" |
| 358 | `release` | the click "Give the seat back" |
| 374 | `sellOnBoard` | the TTE takes cash |

**Two people click at the same moment, and one seat is left:**

1. Both want the lock on the coaches. Rahim gets it. Karim waits.
2. Rahim finds KA-12, reserves it, and his transaction ends.
3. Now Karim gets the lock. He looks **again**, finds nothing, and hears "No seat is free".

If the lock was missing, the key of `SeatReservation` would still stop the second row. But then Karim sees an error, although maybe another seat is free.

**Online and cash at the same moment:** both lock the same booking first. The second one sees the hold of the first one. The index `SeatUpgrade_one_active_key` is the last guard: one booking has at most one open or finished change.

**Why always the same order of locks** (booking, trip, coaches): when one request locks A and then B, and another one B and then A, both can wait forever. This is a deadlock.

## 5. The button "Arrived" (`services/tte.service.js`)

| Line | Function | What it does |
|---|---|---|
| 94 | `listTrips` | trains that start in the next 2 hours or are still running |
| 150 | `getTrip` | one train: position, next stop, coaches, standing passengers |
| 196 | `getCoach` | every seat with its passenger. NID and phone are hidden |
| 262 | `arrive` | moves the train, and sends the messages |
| 360 | `findTicket` | search by PNR, only on this train |
| 391 | `sellUpgrade` | the change for cash |
| 424 | `listCash` | the cash of this TTE today |

**Two TTEs press at the same moment.** The page sends the stop that it shows (`stopIndex`). `moveToStop` changes the trip only when it is still at the old stop:

```sql
UPDATE "Trip" SET "currentStopIndex" = 1 WHERE id = 5 AND "currentStopIndex" = 0
```

The second request changes 0 rows and hears "Somebody has already pressed this". Without this, the train would jump over a station.

**One message for each station.** `EmailOutbox` has the unique key (`bookingId`, `type`, `stopIndex`). Before an email goes out, the job looks again if a seat is still free. The SMS goes out after the transaction, so a problem with one SMS does not stop the train.

**Two positions, side by side.** "Last station" is what a TTE has pressed. "By the timetable" is where the train should be now. `getTimetablePosition` (`domain/upgrade.js`) calculates it from the stop times. Example: 703 at 16:00 is between Chattogram and Feni, and arrives at 16:20. It is only information. Trains are late, so the time alone frees no seat.

## 6. The payment (`services/payables.js`, line 40)

The payment code already knows many difficult cases: second clicks, lost messages, late money. I did not want to copy it for the 50 taka.

**Strategy pattern:** the same way, with some steps that can be changed. `payment.service.js` is the way. `payables.js` has two small objects, `ticket` and `upgrade`, with the same functions: `withOwn`, `getPrice`, `begin`, `getPage`, `lock`, and so on. `Payment.upgradeId` says which one is used.

**Simpler alternative:** `if (upgradeId)` in every step. It is fine for one step. Here there are many steps, and it is easy to forget one.

**Late money:** Rahim pays, but the message of the company comes after the 5 minutes. If KA-12 is still free, he gets it. If not, he gets the 50 taka back, and his standing ticket stays valid.

## 7. The database

| New | Why |
|---|---|
| `Trip.currentStopIndex` | where the train is. Empty: not started |
| `SeatUpgrade` | one row for each try: HELD, DONE, EXPIRED or RELEASED |
| `Payment.upgradeId` | empty: for the ticket. Else: for the change |
| `EmailOutbox.stopIndex` | a new message is possible at the next station |

**A partial unique index** looks only at some rows: `UNIQUE (bookingId) WHERE status IN ('HELD', 'DONE')`. So a booking can have many old tries, but only one that counts.

## 8. The website

| File | What it is |
|---|---|
| `features/tte/TrainListPage.jsx` | `/tte`: the trains, with a search by number or name |
| `features/tte/TrainPage.jsx` | `/tte/trips/:tripId`: the button, the standing passengers, the PNR search, the coaches |
| `features/tte/CashPage.jsx` | `/tte/cash`: the cash of today |
| `features/booking/UpgradePage.jsx` | `/bookings/:id/upgrade`: the page of the passenger |
| `components/ConfirmButton.jsx` | the first click asks, the second one does it. For steps that nobody can undo |

`HoldPanel.jsx` (the clock and the payment button) is used for tickets and for the 50 taka. `ComingSoonPage.jsx` is deleted: every role has real pages now.

## 9. Beginner and industrial

The beginner version is in `beginner/seatUpgrade.service.beginner.js`. I tried it with the API tests: 26 passed and 5 failed.

| | Beginner | Industrial |
|---|---|---|
| Two people, one seat | both see "free", one gets an ugly error | the second one waits, and then hears "no seat is free" |
| Two fast clicks | the second click breaks | the second click keeps the same seat |
| Online and cash at the same moment | one of them breaks in the middle | one wins, the other one gets a clear answer |
| The server stops in the middle | a seat is taken, and nobody has it | the transaction takes everything back |
| Hold, give back, hold again | possible without end | 5 minutes of waiting |
| Code | short, easy to read | longer, with locks in a fixed order |

## 10. Tests

| File | What it checks |
|---|---|
| `backend/tests/api/upgrade.test.js` | 34 tests with the real database: seat, price, time, two people, online and cash, late money, roles |
| `backend/tests/unit/upgrade.test.js` | 7 tests: where the train should be, also over midnight |
| `backend/tests/integration/bookingRules.test.js` | 2 new tests: the database refuses a second change, and a second payment |
| `features/tte/tte.test.jsx`, `features/booking/UpgradePage.test.jsx` | 29 tests of the new pages |
| `e2e/tests/tte.spec.js` | a real browser at 375 px: the train leaves, one passenger pays online, one pays the TTE |

**How a test finds a bug:** I planted 9 bugs in a copy of the code. The tests found 8 of them. The missed one was "the seat is only free for the next part of the route". So I added the test "a seat that somebody has from a later station on is only for short journeys". Now this bug is found too.

## 11. Security and performance

- Only the role TTE can use `/api/tte`. Without a login: 401. With another role: 403.
- The NID and the phone never leave the server in full. The PNR goes in the body, not in the address, because addresses are written into logs.
- The search by PNR has a limit of 30 in a minute, so nobody can try many numbers.
- A passenger sends no seat and no price. The server decides both.
- The seats of one coach need one question, not 56.
- The page of a train asks one question for each standing passenger. That is fine for some passengers. With hundreds of them, one question for all would be better.
