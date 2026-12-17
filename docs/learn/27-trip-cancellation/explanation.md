# The railway cancels a train (P7 part 2)

Covers R22.11. The rules are in `docs/BUSINESS_RULES.md`, "The railway cancels a whole train".

## The idea

In part 1, one passenger cancelled one ticket. Now the **admin** cancels a whole train. Every passenger gets 100% back, and nobody has to do anything.

There can be hundreds of bookings. So the work has two steps:

1. **Mark the trip.** One small change in one row: `Trip.cancelledAt`. From this moment, nobody can buy a ticket.
2. **Cancel every booking**, one after the other, each in its own transaction.

When the server stops during step 2, the trip is still marked. A job looks every minute: "Which bookings still have seats on a cancelled trip?", and finishes them.

## One example

Rahim has paid 403 taka for train 703. Karim holds a seat and has not paid.

1. The admin opens "Trips", and types the date and 703. `GET /api/admin/trips` answers: 1 paid ticket, 403 taka, 1 booking without a payment.
2. The admin clicks "Cancel this train", reads the warning, writes "Flood near Feni" and confirms. The page sends `POST /api/admin/trips/7/cancel`.
3. `markCancelled` writes the time, the reason and the admin into the row of the trip.
4. `seats.changed` goes out. Every open seat page loads again and shows "The railway has cancelled this train".
5. `cancelBookings` finds two bookings. Rahim: ticket cancelled, refund of 403 taka, email. Karim: the hold ends, and Karim can book another train at once.
6. Rahim gets an SMS. After about 10 minutes, the payout job of part 1 pays the refund.

## Files

| File | Lines | What it does |
|---|---|---|
| `backend/prisma/migrations/20261216080000_add_trip_cancellation/migration.sql` | all | three new columns for `Trip`, two new enum values, and a CHECK: a reason exactly when cancelled |
| `backend/src/services/tripCancellation.service.js` | 1-198 | the main part, see below |
| `backend/src/repositories/trip.repository.js` | 137, 149, 167, 182 | the lock, the cancelled trips, the marking, one trip for the admin |
| `backend/src/services/booking.service.js` | 279 | a hold asks again if the trip is cancelled |
| `backend/src/services/payment.service.js` | 389 | a payment asks too, and then gives the money back |
| `backend/src/services/seatAvailability.service.js` | 56-78 | the phase `CANCELLED` for the search and the seat page |
| `backend/src/routes/admin.routes.js`, `validators/admin.validator.js` | | the two new addresses, only for the role ADMIN |
| `backend/src/jobs/index.js` | | the job that finishes the work |
| `frontend/src/features/admin/TripsPage.jsx` | 1-207 | the page of the admin |
| `TripCard.jsx`, `SeatPage.jsx`, `BookingRow.jsx`, `BookingResult.jsx` | | what passengers see |

No new package.

## The service, function by function

**`cancelTrip` (line 171)** is called by the route.

```js
where: { id, cancelledAt: null, departureAt: { gt: data.cancelledAt } }
```

The question and the change are **one** step in the database. Two admins click at the same moment: the second one waits for the first one, then `cancelledAt` is not null any more, and nothing changes. The first reason stays. After it, we read the trip. When it is still not cancelled, the train has left, and the answer is 409 `TRIP_HAS_LEFT`.

It cancels at most 50 bookings while the admin waits. The job does the others, and the page says how many are left.

**`cancelBookings` (line 145)** is called by `cancelTrip` and by the job. It finds the bookings, and calls `cancelOne` for each. An error is written to the log, and the next booking goes on. The job tries the broken one again in the next minute.

**`cancelOne` (line 100)** locks the booking, and looks at the status again **after** the lock, because the passenger may have cancelled in the last millisecond. Then, in one transaction: cancelled, seats free, refund, email. So there is never a cancelled ticket without a refund. The SMS comes after the transaction. When it fails, the refund and the email are already safe.

## The lock: `FOR SHARE`

The danger: Karim clicks "Continue". The server checks: the train is not cancelled. Now the admin cancels the train, and step 2 finds no booking of Karim. Then Karim's hold is saved. Karim has a seat on a train that does not run.

So a hold reads the trip with `SELECT ... FOR SHARE` (`lockAndCheckCancelled`, line 137):

- Many people can have this lock at the same time. Buyers do not wait for each other.
- The UPDATE of the admin must wait until all of them are finished. Then step 2 sees their bookings.
- When the admin is first, the buyers wait, and then see "cancelled".

The simple alternative is `FOR UPDATE`. It is also safe, but then all buyers of one train stand in one line.

## Beginner and final version

The simple version is in `beginner/tripCancellation.service.beginner.js`. I ran the same 28 tests with both, and both pass. So the simple one is correct for these cases. In this task, I wrote the final version first and the simple one after it, not in the usual order.

| Point | Beginner version | Final version | What it gives |
|---|---|---|---|
| Two clicks at the same moment | First read, then write. Both can read "not cancelled", and the second reason can replace the first | The question is inside the UPDATE | One reason, always |
| Numbers for the admin | Loads all bookings with seats and payments, and counts in JavaScript | The database counts | Fast, also with 800 passengers |
| Waiting time of the admin | Until all bookings are done | At most 50, then the job | No browser that gives up |
| Open seat pages | Change at the end | Change at once, and again at the end | Nobody chooses seats for nothing |
| Place of the questions | Directly in the service | In the repositories | The organizer page of P8 uses the same ones |

## Why the search does not use the cache here

The list of trains is in the cache for a short time. "Cancelled" must be true **now**. So the search asks the database each time, with one small question for all trains together (`findCancelledIds`). This is the same idea as for the free seats (BR-30).

## Security

- Both addresses need the role ADMIN. A guest gets 401, and every other role 403.
- The reason has 5 to 200 letters. The page shows it as text, so HTML inside it does nothing.
- The database saves who has cancelled the train. Only the admin page shows the name.

## The tests

| File | Framework | What it checks |
|---|---|---|
| `backend/tests/api/tripCancellation.test.js` | Jest + Supertest | 28 tests with the real database |
| `frontend/src/features/admin/TripsPage.test.jsx` | React Testing Library | search, warning, reason, errors |
| `SearchPage`, `SeatPage`, `BookingPage`, `MyBookingsPage` tests | React Testing Library | one new test each |
| `e2e/tests/tripCancel.spec.js` | Playwright | buy, cancel as admin, and get the money, in a real browser |

The most important one is "sells no ticket while the cancellation is running":

1. **Arrange:** a transaction cancels the trip, and stays open.
2. **Act:** Rahim sends a hold. `waitForBlockedQuery` waits until the database says that a query is waiting for a lock. Then the transaction ends.
3. **Assert:** the answer is 409 `SALE_CANCELLED`, and there is no booking.

Without the lock, no query ever waits, and the test fails.

`travel.test.js` had the test "asks the database only once". Now it checks two things: the trains are loaded once, and the cancelled trips are asked each time.

## Not in this part

- The organizer gets this function with the portal in P8.
- Counter and standing tickets do not exist yet. They come in P8 too.
- `tripCancel.spec.js` really cancels train 741, so it has its own day. Other browser tests must not use this day.
