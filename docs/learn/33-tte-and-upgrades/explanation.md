# Task 33: TTE pages and the change from standing to a seat (P8 part 5)

Date: 2026-12-17. Requirements: R1.10, R1.11, R1.12, R8.5, R8.6, and a part of DB5. Rules: BR-07, BR-22, BR-26, and the section "TTE and the change to a seat" in `BUSINESS_RULES.md`.

## 1. What it does

The TTE is the person who checks the tickets on the train. A standing passenger can get a free seat for 50 taka while the train is running.

**Example:** train 703, Chattogram to Dhaka. It leaves at 15:00 and is in Feni at 16:20. Rahim stands in coach KA. Nila has seat KA-12, only up to Feni.

1. At 16:00 the page of the TTE says "Current stop: Chattogram. Next stop: Feni". Nobody has pressed anything.
2. Rahim opens "My bookings" and clicks "Look for a free seat". KA-12 is free from Feni to Dhaka.
3. He clicks "Take this seat for 50". KA-12 is his for 5 minutes.
4. He pays. His ticket says "KA-12" now. The PNR is the same.
5. He gets an email and an SMS: "You have seat KA-12 now, from Feni to Dhaka".

Or he gives his NID and 50 taka to the TTE. The TTE searches for the NID, clicks "Find a free seat", chooses one, and confirms the cash.

**What has changed (2026-12-16):** in the first version, the TTE pressed a button at every station, and a message went to all standing passengers. Sakib wanted the timetable to do it. So the button and its column in the database are gone. The messages are back, but now a job sends them (section 5).

## 2. Where is the train? (`domain/trainPosition.js`)

We have no GPS. But the database has the time of every stop. So time + timetable = position.

| Line | Function | What it does |
|---|---|---|
| 29 | `getTrainPosition` | the current stop, the next stop, and `seatsFrom` |
| 84 | `isOnTrain` | true from the station where the passenger gets on, until they get off |
| 97 | `canGetSeat` | is there still a part of the journey after `seatsFrom`? |

Train 703 during the day:

| Time | Current stop | Next stop | `seatsFrom` |
|---|---|---|---|
| 14:59 | none, not started | Chattogram | |
| 16:00 | Chattogram | Feni | Feni: between the stops, Nila still sits there |
| 16:20, the train stands in Feni | Feni | Gunabati | Feni: Nila has got off |
| 16:30 | Feni | Gunabati | Gunabati |

**On the last part, no change is possible.** The next stop is the destination, so no journey is left for the new seat. A train with only two stops has only this last part.

**Midnight:** a stop has minutes of the day and a day offset. 00:30 on the next day is "30 minutes, day 1". `toMoment` makes a real moment from the date of the trip, the minutes and the offset.

**Why is the position not saved?** A saved position must be moved by a person or by a job, and it can be wrong. A calculated one is always right for this second. It costs almost nothing, because the stops are read anyway.

**Limit:** a real train can be late. The system does not know it.

These functions know no database. So they are easy to test and to read.

## 3. A free seat (`repositories/upgrade.repository.js`, line 41)

```sql
SELECT ... FROM "Coach" coach
CROSS JOIN generate_series(1, coach."seatCount") AS seat
WHERE ... AND NOT EXISTS (a reservation of this seat on this part of the route)
ORDER BY coach.id <> ownCoachId, coach.position, seat
```

1. `CROSS JOIN generate_series` makes one row for each seat number. We have no table with seats (AD-05).
2. `NOT EXISTS` keeps only the seats without a reservation **from `seatsFrom` to the destination**.
3. `ORDER BY coach.id <> ownCoachId`: false comes before true. So the own coach comes first.

Online, the passenger gets the first seat. The TTE sees them all and chooses.

**A seat can be free now, but not for you.** Somebody may get on later and have this seat from there. Then it is free only for short journeys.

## 4. One seat, two people (`services/seatUpgrade.service.js`)

| Line | Function | What it does |
|---|---|---|
| 69 | `lockStanding` | locks the booking and the trip, and checks: paid, standing, on the train now |
| 116 | `takeSeat` | locks the coaches, looks which seats are free, and reserves one |
| 170 | `finish` | the money is here: new seat in the ticket, old standing place free, email |
| 206 | `takeSeatAgain` | late money: is the same seat still free? |
| 233 | `confirm` | called when an online payment arrives |
| 264 | `sendDoneSms` | the SMS after the change |
| 297 | `expireOverdue` | ends the holds after 5 minutes. A job calls it every minute |
| 334 | `hold` | the click "Take this seat" |
| 394 | `release` | the click "Give the seat back" |
| 410 | `sellOnBoard` | the TTE takes cash |
| 439 | `findSeatsFor` | the free seats, only to show them |

**Two people click at the same moment, and one seat is left:**

1. Both want the lock on the coaches. Rahim gets it. Karim waits.
2. Rahim finds KA-12, reserves it, and his transaction ends.
3. Now Karim gets the lock. He looks **again**, finds nothing, and hears "No seat is free".

If the lock was missing, the key of `SeatReservation` would still stop the second row. But then Karim sees an error, although maybe another seat is free.

**Online and cash at the same moment:** both lock the same booking first. The second one sees the hold of the first one. The index `SeatUpgrade_one_active_key` is the last guard: one booking has at most one open or finished change.

**Why always the same order of locks** (booking, trip, coaches): when one request locks A and then B, and another one B and then A, both can wait forever. This is a deadlock.

## 5. The pages of the TTE (`services/tte.service.js`)

| Line | Function | What it does |
|---|---|---|
| 63 | `listTrips` | the trains that run now, by the timetable |
| 105 | `getTrip` | one train: position, coaches, standing passengers |
| 134 | `getCoach` | every seat: who sits there, and from where it is free. NID and phone are hidden |
| 217 | `findTickets` | search by PNR or NID, only on this train |
| 250 | `listFreeSeats` | the seats for one standing passenger |
| 276 | `sellUpgrade` | the change for cash |
| 309 | `listCash` | the cash of this TTE today |

**The TTE chooses KA-12, but somebody is faster.** The page shows the free seats without a lock, so the list can be old. `takeSeat` locks the coaches and looks **again**. If KA-12 is gone, the TTE reads "This seat is not free any more. Please choose another one." They have to give the cash back or take another seat.

**The NID search** compares the last 13 digits (`toPersonKey`). So an old NID is found with and without the year of birth in front. One person can have more than one ticket, so the answer is a list.

**Email and SMS.** The email is a row in `EmailOutbox`, saved in the same transaction as the seat. So there is no email without a seat. The SMS goes out after the transaction. When it fails, the passenger still has the seat. Two equal messages of the payment company send only one SMS: `takeMoney` in `payment.service.js` says `true` only for the first one.

**"Updates by itself":** `useLiveApi.js` asks the server again every 20 seconds, and when the TTE comes back to the tab.

### The message "a seat is free" (`services/seatNotice.service.js`)

A standing passenger should not look at the website all the time. So a job looks for them every minute.

| Line | Function | What it does |
|---|---|---|
| 119 | `tellStanding` | the start: goes through all running trains |
| 83 | `tellTrain` | one train: who stands, and who has not got the message yet? |
| 67 | `tellPassenger` | is a seat free for this passenger? Then save the message and send the SMS |
| 33 | `saveNotice` | one transaction: lock the booking, save the `SeatNotice` and the email |

**Example:** at 15:00 train 703 leaves Chattogram. The job sees: next stop Feni, and KA-12 is free from Feni to Dhaka. Rahim gets an email and an SMS. At 15:01 the job runs again, but Rahim has a row in `SeatNotice`, so nothing happens. At the next stops, he gets no message either: **one for each journey**. First it was one for each stop, but on a train with many stops this is too much (Sakib, 2026-12-16).

**Idempotent** means: run it twice, and the result is the same as once. The key of `SeatNotice` does it. `createMany` with `skipDuplicates` gives the count 1 only to the first one, and only the first one sends the SMS.

**The row first, then the SMS.** If the server stops in between, one SMS is lost. The other way round, the passenger could get the same SMS again and again.

**A late email is not sent.** When the mail server was down and the train is already further, `isStillNeeded` in `emailOutbox.service.js` stops the email.

**It holds no seat.** Everybody who stands gets the message, and the first one who clicks gets the seat.

## 6. The payment (`services/payables.js`, line 40)

The payment code already knows many difficult cases: second clicks, lost messages, late money. I did not want to copy it for the 50 taka.

**Strategy pattern:** the same way, with some steps that can be changed. `payment.service.js` is the way. `payables.js` has two small objects, `ticket` and `upgrade`, with the same functions: `withOwn`, `getPrice`, `begin`, `getPage`, `lock`, and so on. `Payment.upgradeId` says which one is used.

**Simpler alternative:** `if (upgradeId)` in every step. It is fine for one step. Here there are many steps, and it is easy to forget one.

**Late money:** Rahim pays, but the message of the company comes after the 5 minutes. If KA-12 is still free, he gets it. If not, he gets the 50 taka back, and his standing ticket stays valid.

## 7. The database

| New | Why |
|---|---|
| `SeatNotice` | this passenger has heard about a free seat. One row for each journey |
| `SeatUpgrade` | one row for each try: HELD, DONE, EXPIRED or RELEASED |
| `Payment.upgradeId` | empty: for the ticket. Else: for the change |

**Two migrations.** `20261216180000_add_seat_upgrades` was already used and pushed, so nobody may change it any more. `20261217010000_move_trains_by_timetable` takes back what the timetable does now: two columns and one email type. PostgreSQL cannot remove a value from an enum. So the migration makes a new enum, moves the column to it, and deletes the old one.

**A partial unique index** looks only at some rows: `UNIQUE (bookingId) WHERE status IN ('HELD', 'DONE')`. So a booking can have many old tries, but only one that counts.

**A third migration:** `20261217020000_add_seat_notices` adds the table `SeatNotice`, the email type `SEAT_FREE`, and the stop in `EmailOutbox`. `20261217030000_one_seat_notice_per_journey` changes the keys to one message for each journey.

## 8. The website

| File | What it is |
|---|---|
| `features/tte/TrainListPage.jsx` | `/tte`: the trains that run now, with a search by number or name |
| `features/tte/TrainPage.jsx` | `/tte/trips/:tripId`: where the train is, the search by PNR or NID, the standing passengers, the coaches |
| `features/tte/GiveSeat.jsx` | choose a free seat and take the cash. Used in the list and in the search |
| `features/tte/useLiveApi.js` | asks the server again every 20 seconds |
| `features/tte/CashPage.jsx` | `/tte/cash`: the cash of today |
| `features/booking/UpgradePage.jsx` | `/bookings/:id/upgrade`: the page of the passenger |
| `components/ConfirmButton.jsx` | the first click asks, the second one does it. For steps that nobody can undo |

`HoldPanel.jsx` (the clock and the payment button) is used for tickets and for the 50 taka. `ComingSoonPage.jsx` is deleted: every role has real pages now.

## 9. Beginner and industrial

The beginner version is in `beginner/seatUpgrade.service.beginner.js`. I tried it with the API tests: 32 passed and 7 failed.

| | Beginner | Industrial |
|---|---|---|
| Two people, one seat | both see "free", one gets an ugly error | the second one waits, and then hears "no seat is free" |
| Two fast clicks | the second click breaks | the second click keeps the same seat |
| Online and cash at the same moment | one of them breaks in the middle | one wins, the other one gets a clear answer |
| The server stops in the middle | a seat is taken, and nobody has it | the transaction takes everything back |
| Hold, give back, hold again | possible without end | 5 minutes of waiting |
| After the change | no email and no SMS | the passenger gets both |
| Code | short, easy to read | longer, with locks in a fixed order |

## 10. Tests

| File | What it checks |
|---|---|
| `backend/tests/unit/trainPosition.test.js` | 17 tests: position and seats, minute by minute, also over midnight |
| `backend/tests/api/upgrade.test.js` | 48 tests with the real database: list, seat, price, NID, SMS, the messages about a free seat, two people, online and cash, late money, roles |
| `backend/tests/integration/bookingRules.test.js` | the database refuses a second change, and a second payment |
| `features/tte/tte.test.jsx`, `features/booking/UpgradePage.test.jsx` | 30 tests of the new pages |
| `e2e/tests/tte.spec.js` | a real browser at 375 px: one passenger pays online, the other one shows the NID and pays the TTE |

The tests of the button are gone, because the button is gone.

**How a test finds a bug:** I planted 10 bugs in a copy of the code. One was "every message of the payment company sends an SMS". The first test did not find it, because its messages came one after the other. Now three come at the same moment, and the bug is found. For the messages about a free seat, I planted 6 more bugs, and all were found.

## 11. Security and performance

- Only the role TTE can use `/api/tte`. Without a login: 401. With another role: 403.
- The NID and the phone never leave the server in full. The PNR goes in the body, not in the address, because addresses are written into logs.
- The search by PNR or NID has a limit of 30 in a minute, so nobody can try many numbers. The NID goes in the body too.
- A passenger sends no seat and no price. The server decides both. The TTE sends a seat, and the server checks it.
- The seats of one coach need one question, not 56.
- The free seats for a passenger are asked for only after the click "Find a free seat".
