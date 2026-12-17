# P4 part 2: Seat page, booking page, live updates

Branch: `feature/seat-booking`. Requirements: R3.1, R3.2, R3.4, R3.5, R9.5, R10.2 (page), R13.1 to R13.3, R16.6, R26.1. Rules: BR-02, BR-08, BR-09, BR-20, BR-25, BR-29, BR-37, BR-44.

## 1. The idea

Click a class in the results, choose a coach and up to 4 seats, and click "Continue". The booking page shows how much time is left. When somebody else takes or returns a seat, your page changes by itself.

| Page | What it does |
|---|---|
| `/trips/1/seats?from=CGP&to=DAC&class=SNIGDHA` | Classes, coaches, seats |
| `/bookings/9` | Countdown, "Proceed to payment", "Release seats" |
| `/bookings` | The newest 20 bookings, and the tickets left today |

## 2. New words

| Word | Meaning |
|---|---|
| HTTP request | The browser asks, the server answers, finished. The server cannot start by itself |
| WebSocket | A line that stays open. Both sides can send at any time |
| Socket.IO | A package on top of WebSocket. It connects again by itself after a lost connection |
| Room | A group of open lines. We have one room per trip |
| Event | A short note inside our server: "seats of trip 7 have changed" |
| Lazy expiry | A hold is over when its time is over, also when nobody has changed the row yet |

## 3. One example from start to end

Rahim and Karim both look at train 741. Karim has chosen KA-7 and KA-8.

1. Rahim clicks "Continue" with KA-7. `booking.service.js` saves the hold in one transaction.
2. **After** the transaction, it emits `seats.changed` with the trip, and `hold.saved` with the end of the hold.
3. `seatUpdates.js` hears the first event and sends "seats.changed" to the room of this trip.
4. The page of Karim asks `GET /trips/:id/seat-map` again. KA-7 is now `IN_PROGRESS`.
5. KA-7 is one of Karim's chosen seats, so `checkSeats()` puts it in `lost`, and the pop-up opens.
6. `holdTimers.js` has heard the second event. 8 minutes later it ends the hold, and step 3 and 4 happen again. KA-7 is white.

**Why after the transaction?** If the database takes the change back, everybody would see something that never happened.

**Why does the message not say which seat?** The page then has only one source: the seat map. A lost or late message can never leave a wrong colour. It also tells nobody who has booked.

## 4. Who ends a hold?

Three parts, and each one has its own job:

| Part | When | If it is missing |
|---|---|---|
| The check in every query (`expiresAt <= now`) | always | Wrong. This is the rule |
| The timer for each hold | 0.1 s after the end | Open pages show the free seat later |
| The job | every minute | Rows stay "HELD" in the table, for example after a restart |

This is the design of big ticket sites: the rule never depends on a timer.

## 5. Files

| File | What it does |
|---|---|
| `backend/src/container.js` | Builds all services in one place. This code was in `app.js` before |
| `backend/src/events/eventBus.js` | `on` and `emit`. A broken listener cannot break a booking |
| `backend/src/realtime/seatUpdates.js` | Socket.IO: login, rooms, number of people |
| `backend/src/realtime/holdTimers.js` | One timer for each hold |
| `backend/src/services/seatMap.service.js` | Now also sends the train, the times, all classes and the tickets left today |
| `backend/src/repositories/ticketCounter.repository.js` | `findUsedQuotas` counts bookings, without holds that are over |
| `frontend/src/api/liveSeats.js` | The line to the server |
| `frontend/src/hooks/useCountdown.js` | The countdown |
| `frontend/src/hooks/useApi.js` | New: `reload()`, which keeps the old data until the new data is here |
| `frontend/src/features/booking/seatSelection.js` | Chosen, free and lost seats. Plain functions without React |
| `frontend/src/features/booking/SeatPage.jsx` | Puts the parts of the seat page together |
| `frontend/src/features/booking/{Pickers,SeatGrid,JourneyCard,LostSeatsDialog}.jsx` | The parts you see |
| `frontend/src/features/booking/{BookingPage,MyBookingsPage}.jsx` | The other two pages |

`SeatLayout.jsx` from P3 is deleted: the seat page replaces it. Its address in the API (`/coach-classes/:code/layout`) is still there.

## 6. Beginner and industrial version

Only the countdown and the live updates have two versions. For the pages, both would be almost the same.

### Countdown

| | Beginner | Industrial |
|---|---|---|
| How | Takes away 1 every second | Remembers the end, and compares it with the clock |
| PC sleeps for 5 minutes | Shows 5 minutes too much | Right after the next tick |
| Clock of the PC is wrong | Right | Right: the server sends `remainingMs`, not only a time of day |

### Live updates

| | Beginner | Industrial |
|---|---|---|
| 20 changes in one second | 20 requests | At most 1 per second, and the last change is never lost |
| After a lost connection | Old colours until the next change | Loads the map again (R13.2) |
| Login token too old (15 minutes) | No live updates any more | Gets a new token and connects again |

Both beginner versions work when you try them quickly by hand. The same tests show the difference; the result is in section 8.

## 7. Details that are easy to miss

- **`watch` has an answer.** The page loads the map only after the server says "you are in the room". Otherwise a change between the two steps would be lost.
- **Token, not cookie, for the live line.** A browser sends cookies also when another website opens the line.
- **The last 5 seconds.** The payment button disappears, because a click would reach the server too late. The server still checks: 7:59.999 is right, 8:00.000 is refused.
- **`<dialog>` and `showModal()`:** the browser keeps the keyboard inside the pop-up, and Esc closes it.
- **Colour is not the only sign:** ✓, … and × are on the seats, and a screen reader hears "KA-12, Booked". A dark seat with the word "held" is one you are holding already.
- **`role="status"` on a heading** makes it no heading for a screen reader. A test found this mistake in the booking page.

## 8. Tests

| File | What it checks |
|---|---|
| `backend/tests/unit/holdTimers.test.js` | Not before the end, at most 1 s after it, database problems |
| `backend/tests/api/seatUpdates.test.js` | Real connections: right room, no message after a failed hold, no login = no line |
| `frontend/src/features/booking/SeatPage.test.jsx` | Colours, coaches, classes, limit, pop-up, lost connection |
| `frontend/src/features/booking/BookingPage.test.jsx` | Countdown, sleeping PC, last 5 seconds, release |
| `frontend/src/api/liveSeats.test.js` | Once per second, new token |
| `e2e/tests/booking.spec.js` | Two real browsers, a lost connection, a phone |

**Planted bugs:** 14 bugs, one after the other, in a copy of the project. 13 were planned. Bug 13 (a new hold does not tell its end to the timer) was **missed at first**: the test sent this event itself, so it never checked that a real hold sends it. The test now uses a real hold and a real payment start, and a 14th bug checks the payment. All 14 are caught now. Lesson: when a test does a step itself, it does not test that step.

**Beginner versions with the same tests:** the beginner countdown fails 4 of 9 tests. The sleeping PC is the real mistake. The other three fail because the test clock jumps over many seconds at once. The beginner live updates fail 3 of 4 tests of their own, and the page test with the lost connection.

## 9. Not built yet

- The payment. "Proceed to payment" gives 2 more minutes and shows a text. It comes in P5.
- One server only. With two servers, Socket.IO needs an adapter (Redis), because each server knows only its own open lines.
- The website online (P9) needs the address of the API for the live line: Vercel cannot pass on WebSockets.
