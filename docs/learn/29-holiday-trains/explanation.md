# Task 29: holiday trains (P8 part 2)

Date: 2026-12-16. Requirements: R2.3, R22.10. Rules: BR-10, BR-16, BR-24, BR-40, BR-43.

## 1. What it does

The organizer creates a new train for a holiday. They copy a normal train, change the start time, take out stations, choose the coaches and a period. The system gives the number, from 901 to 999. Passengers find the train in the search. A seat costs 20% or 30% more, and the ticket is not refundable.

| Address | What |
|---|---|
| `GET /api/organizer/holiday-trains` | the list |
| `GET /api/organizer/holiday-trains/preview` | the new times, nothing is saved |
| `POST /api/organizer/holiday-trains` | create |
| `DELETE /api/organizer/holiday-trains/:number` | remove the days without passengers |

Only the role ORGANIZER can use them.

## 2. The main idea: a normal train with a period

A holiday train is a row in `Train` with its own stops in `TrainStop`, like every other train. So the search, the seats, the payment and the ticket work without a new version. Only the period and the coaches are in two small new tables: `HolidayTrain` and `HolidayTrainCoach`.

Each trip of it has `specialOccasion = true`. This one mark decides the higher price and "no refund".

## 3. Times over midnight

File: `backend/src/domain/holidayTrain.js`, function `buildHolidayStops` (line 36).

A time has two parts in the database: minutes after midnight, and the day (0 or 1). It is hard to add 6 hours to two parts. So we use one number:

1. `toTotal`: "00:50 on the next day" = 1 x 1440 + 50 = 1490.
2. Add the same shift to every time.
3. `toStopTime`: 1490 = day 1, 50 minutes = "00:50+1".

**Example.** Train 703 leaves Chattogram at 15:00 and reaches Dhaka at 20:45. The new start is 21:30.

- shift = 21:30 - 15:00 = 390 minutes
- Dhaka: 1245 + 390 = 1635 = 1 day and 195 minutes = **03:15+1**

Without the first station, the next one is the new start: its arrival is empty and its distance is 0.

## 4. The final service, step by step

File: `backend/src/services/holidayTrain.service.js`

### `add` (line 131)

| Line | What | Why |
|---|---|---|
| 64 | `copyStops` | reads the normal train and makes the new times |
| 95 | `checkPlan` | berths only at night, not in the past, not too late today |
| 141 | `lockAndFindLastNumber` | **first the lock, then the highest number** |
| 150 | `insertHolidayTrain` | train, stops, period and coaches together |
| 157 | `insertNewTrips` | the days that are in the next 12 days |

The job creates the later days, like for all trains (`tripGeneration.service.js`, line 60).

### `remove` (line 177)

| Line | What | Why |
|---|---|---|
| 179 | `expireOverdue` | a hold that is over must not keep a day |
| 183 | `endHolidayTrain` | from now on, the job creates no new day |
| 193 | `lockTrips` | **wait for a buyer** who is just taking a seat |
| 196 | `removeEmptyTrips` | only now look who has a seat |
| 205 | `events.emit` | after the transaction: open seat pages load again |

A day with passengers stays. The organizer cancels it on the page "Trips", and everybody gets 100% back.

### Why a table lock?

The question is "what is the highest number?". Two organizers can ask at the same moment, both read 901, and both want 902. We cannot lock the row of 902, because it does not exist yet. So we lock the table for writing. Only organizers write here, and only a few times a year. Reading goes on.

## 5. Beginner version and final version

Beginner version: `docs/learn/29-holiday-trains/beginner/holidayTrain.service.beginner.js`.

I ran the same 46 API tests on it. 44 passed, and these 2 failed:

- **"gives two organizers two numbers at the same moment":** one of three organizers got an error 500.
- **"waits for a buyer, and then keeps the day":** it removed a day on which a buyer was just taking a seat.

With the final version, all 46 pass.

| | Beginner | Final | Why |
|---|---|---|---|
| Database | `prisma` in the service | repositories | all queries in one place |
| Error in the middle | a train without stops or days can stay | nothing is saved | one transaction |
| Two organizers | same number, error 500 | the second one waits | table lock |
| A buyer at the same moment | can lose the seat | keeps it, and the day stays | lock on the trips |
| Creating 12 days | one query for each trip and each coach, up to about 260 | one for all trips, one for all coaches | faster |
| The list | one query for each train and each day | one call | faster |

## 6. Selling a seat

- `domain/fare.js` adds the 20% or 30% when the seat is in an XTRA coach **or** on a holiday train. It is never added twice.
- The search, the seat page and the hold use the same function. So the price is the same everywhere.
- The hold asks again, after the lock, if the day was removed. Then it answers 409 `TRIP_REMOVED`.
- Money that comes after the removal goes back in full.

## 7. The database guards the rules

- `isSpecial` is true exactly for the numbers 901 to 999.
- Only a day of a holiday train can have `removedAt`.
- The period has the right order, and a class has 1 to 21 coaches.

Prisma cannot write these CHECKs, so they are in the migration by hand.

## 8. The website

- `HolidayTrainForm.jsx`: the form. The times next to the stations come from the server (preview), so the rule exists only once.
- `HolidayTrainsPage.jsx`: the list and the removal.
- `RemovableCard.jsx` and `SelectField.jsx`: shared with the page for XTRA coaches.
- `TripCard.jsx` and `Timetable.jsx`: the label "Holiday train", and the period in "Train information".

## 9. Tests

| File | Type | What it checks |
|---|---|---|
| `tests/unit/holidayTrain.test.js` | unit | times over midnight, distances, numbers, price |
| `tests/api/holidayTrains.test.js` | API with a real database | roles, wrong input, numbers, job, buying, removing, late money |
| `HolidayTrainsPage.test.jsx` | website | form, new times, berths only at night, removal |
| `e2e/tests/holidayTrain.spec.js` | browser | the whole way on a phone |

**Planted bugs:** 8 mistakes, one at a time in a copy of the project. The tests found all 8.

## 10. Good to know

- The search keeps its list for up to 30 seconds. A new or removed train can need this time there.
- "Train information" shows the train until the last day. Old tickets always show it.
- 99 numbers in total. After 999, the page says that all numbers are used.

## 11. Questions for you

1. Why do we change "00:50+1" into 1490 before we add the shift?
2. Why can we not lock the row of the new train?
3. What happens to a passenger when the organizer presses Remove?
