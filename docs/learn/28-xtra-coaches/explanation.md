# Task 28: XTRA coaches (P8 part 1)

Date: 2026-12-16. Requirements: R25.1 to R25.3, R9.3, R6.2, R22.10 (the XTRA part), R22.11 (organizer).

## 1. What it does

The organizer adds coaches to a train for a period, for example 2 Shovan coaches on train 703 from 20 to 25 December. They are called `XTRA-KA`, `XTRA-KHA` and so on. Passengers see them as their own line in the search, with a higher price. These tickets are not refundable.

| Address | Who | What |
|---|---|---|
| `GET /api/organizer/extra-coaches` | ORGANIZER | the list |
| `POST /api/organizer/extra-coaches` | ORGANIZER | add |
| `DELETE /api/organizer/extra-coaches/:id` | ORGANIZER | remove |
| `/api/organizer/trips` | ORGANIZER | find and cancel a train, the same code as for the admin |

## 2. The main idea: a plan and real coaches

Trips exist only for the next days. A period can be later. So we save two things:

1. **The plan** (`ExtraCoachPlan`): train, class, number of coaches, first and last day.
2. **The coaches** (`Coach` with a `planId`): one row for each coach on each trip that exists.

When the job creates a new trip, it reads the plans and adds their coaches. Nobody has to do anything.

**Example.** Today is 16 December. The organizer adds 1 coach to train 703 from 20 to 30 December.

1. `lockTrain`: nobody else can change the XTRA coaches of train 703 now.
2. The trips from 20 to 27 December exist. Each one gets `XTRA-KA`.
3. The plan is saved until 30 December.
4. On the next days, the job creates the trips of 28, 29 and 30 December. They get `XTRA-KA` too.

## 3. The price

`domain/fare.js` does it in this order:

1. billable km x class rate
2. plus 20% (SHOVAN, S_CHAIR) or 30% (all others), only for an XTRA coach
3. round up to a whole taka
4. plus ৳20 service charge

Train 703, Chattogram to Dhaka, Shovan: 283 km x 1.35 = 382.05, so 383 + 20 = **৳403**. XTRA: 382.05 x 1.2 = 458.46, so 459 + 20 = **৳479**. The service charge does not get the 20%.

## 4. The final service, step by step

File: `backend/src/services/extraCoach.service.js`

### `add` (line 106)

| Line | What | Why |
|---|---|---|
| 112 | `prisma.$transaction` | all or nothing: never a plan without its coaches |
| 115 | `lockTrain` | **first the lock, then the count** |
| 75 | `checkDays` | is there a day with more than 5? Then 409, and nothing changes |
| 132 | `insertPlan` | for the days that come later |
| 139 | `insertCoaches` | for the trips that exist, all in one query |
| 152 | `tellSeatPages` | after the transaction: open seat pages load again |

### `remove` (line 164)

| Line | What | Why |
|---|---|---|
| 166 | `expireOverdue` | a hold that is over must not keep a coach |
| 174 | `lockTrain` | the job must not create a trip with these coaches now |
| `extraCoach.repository.js:92` | `FOR UPDATE` on the coaches | **wait for a buyer** who is just taking a seat |
| after it | `removeEmptyCoaches` | only now look who has a seat |

A removed coach is not deleted. It gets `removedAt`, because old bookings still point to it.

### Why lock the train, and not the coach?

You can only lock a row that exists. The new coach does not exist yet. So all who change the XTRA coaches of one train lock the same row: the train. Buyers do not lock the train, so they do not wait.

## 5. Beginner version and final version

Beginner version: `docs/learn/28-xtra-coaches/beginner/extraCoach.service.beginner.js`. It is easy to read and does the right thing when only one person works.

I ran the same API tests on it. Two lock tests failed, and this is the lesson of this task:

- **"also when the organizer adds them while the job is running":** nobody waits, so a new trip could miss its XTRA coach.
- **"the removal waits for a buyer, and then keeps the coach":** it removed a coach in which a buyer was just taking a seat.

A third test failed too, but the mistake was in the test and not in the code. I corrected the test. With the final version, all 46 are green.

| | Beginner | Final | Why |
|---|---|---|---|
| Database | `prisma` in the service | repositories | all queries in one place |
| Queries | one or two for each day, and one for each coach | 2 to read and 2 to write | 30 days were about 60 questions |
| Error in the middle | a plan with only some coaches | nothing is saved | one transaction |
| Two organizers | both can count 2, and both add 3 | the second one waits | lock on the train |
| A buyer at the same moment | can lose the seat | keeps it, and the coach stays | lock on the coaches |
| Seat pages | told during the work | told after the commit | nobody loads old data |

## 6. Selling an XTRA seat

- **The server decides.** The page sends only coach and seat. `booking.service.js:185` looks at the coach: does it have a plan? Nobody can ask for the normal price.
- **Not mixed.** Normal and XTRA seats in one booking answer 400 (line 186).
- **Own station quota.** `isExtra` is part of the key of `QuotaAllocation`.
- **Not refundable.** `isRefundable` in `domain/refundPolicy.js:17` says no. The buyer reads this on the seat page and before the payment.
- **Exception:** when the railway cancels the train, everybody gets 100% back, also for XTRA seats.

## 7. The partial unique index

Two coaches of one trip cannot have the same code. But a removed `XTRA-KA` must not block a new one. So the rule counts only coaches that are not removed:

```sql
CREATE UNIQUE INDEX "Coach_active_code_key"
  ON "Coach" ("tripId", "code") WHERE "removedAt" IS NULL;
```

Prisma cannot write the `WHERE`, so it is in the migration by hand.

## 8. The website

- `ExtraCoachesPage.jsx`: the form, the list and the button Remove.
- `classLines.js`: the name ("Shovan XTRA") and the key of a line, used by the search and the seat page.
- `SeatPage.jsx`: `&xtra=true` in the address opens the XTRA coaches.
- `features/staff/TripsPage.jsx`: moved from `features/admin`, because the organizer uses it too.

## 9. Tests

| File | Type | What it checks |
|---|---|---|
| `tests/unit/extraCoaches.test.js` | unit | days of a period, names of the coaches |
| `tests/unit/fare.test.js` | unit | the XTRA price of all 8 classes |
| `tests/api/extraCoaches.test.js` | API with a real database | roles, limits, races, buying, removing, late money |
| `ExtraCoachesPage.test.jsx`, `SeatPage.test.jsx`, `SearchPage.test.jsx`, `BookingPage.test.jsx` | website | form, own line, "not refundable" |
| `e2e/tests/extraCoaches.spec.js` | browser | the whole way: role, add, buy, no cancellation, coach stays |

**How a race test works.** It starts a transaction that holds a lock, then sends the second request, and asks PostgreSQL if somebody really waits. Only then it lets the first one go on. So the test does not depend on luck.

**Planted bugs:** 7 mistakes, one at a time in a copy of the project. The tests found all 7.

## 10. Good to know

- The search keeps its list for up to 30 seconds. A new XTRA coach can appear there 30 seconds later. The seat page is always up to date.
- After a removal, coaches with passengers stay. The plan stays in the list, and Remove can be pressed again later.

## 11. Questions for you

1. Why do we save a plan, and not only the coaches?
2. Why is the lock before the count, and not after it?
3. Why does a removed coach keep its row?
