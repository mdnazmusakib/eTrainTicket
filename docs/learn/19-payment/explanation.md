# P5 part 1: payment, with our own test page

Branch: `feature/payment`. Requirements: R5.2, R5.5, R9.5, R10.1 to R10.7, R15.2. Rules: BR-09, BR-11, BR-15, BR-32, BR-37. Part 2 adds the sandbox of SSLCommerz.

## 1. The idea

You click "Proceed to payment". Another page takes the money (here: our own test page, no real money). Then our server must find out what really happened, and your booking becomes "booked", or your money goes back. **The hard part is not paying. It is every moment in which something goes wrong in between.**

## 2. New words

| Word | Meaning |
|---|---|
| Payment service (gateway) | The company that takes the money, for example SSLCommerz |
| Adapter | A small piece with a fixed form, like a power plug. Our code knows only the form, not the company behind it |
| Idempotent | Doing it twice has the same result as doing it once |
| Idempotency key | A random text for one try to pay. The same key means: "this is the same try, do not start another one" |
| `tranId` / `valId` | Our number for a payment / the number of the payment service |
| Compensation | You cannot undo something, so you do the opposite. Here: a refund |
| Partial unique index | "Unique", but only for some rows. Here: only one `PAID` payment for each booking |

## 3. One example from start to end

Rahim holds KA-12 at 12:00, so until 12:08.

1. 12:02, 6 minutes are left: "Proceed to payment". The website makes a key and sends `POST /api/bookings/9/payments`.
2. `savePayment()` locks the booking, changes HELD to PENDING_PAYMENT, moves the end **2 minutes later**, to 12:10, and saves a `Payment` with its own `tranId`.
3. **After** the transaction, `openPage()` asks the payment service for a page. The browser goes there. It closes at 12:09.
4. Rahim clicks "Pay". The payment service tells our server: "look at payment abc".
5. `settle('abc')` does not believe this message. It asks the payment service itself: paid? which amount? which currency?
6. Everything is the same as in our `Payment`, so `takeMoney()` locks the booking, reads the payment again, and saves CONFIRMED and PAID in **one** transaction.
7. Open seat pages hear `seats.changed`, and KA-12 becomes orange.

**The message gets lost in step 4?** `checkOpenPayments()` runs every minute and calls the same `settle('abc')`. So there is only one way to confirm a booking, not three.

## 4. What happens when something goes wrong

| What happens | Who stops the damage |
|---|---|
| Double click on "Proceed to payment" | The key, unique per booking in the database |
| Two tabs, so two keys | One open payment per booking: both get the same page |
| The confirmation comes twice, or 10 times at once | `withLock()`: one after the other, and each reads the payment again after the lock |
| A false message "paid" | `settle()` asks the payment service itself |
| Paid in time, but we hear it after the end | `takeAgain()`: seats, daily limit and quota again, with the same guards as a hold |
| Late, and a seat is gone | Transaction A takes back all its steps. Transaction B saves a full refund |
| The server stops between step 2 and 3 | The job finds a payment without a page and ends it |

**Why two transactions for the late payment?** Transaction A may already have counted the tickets when it finds that the quota is full. Only a rollback takes back everything. But a rollback would also take back the refund. So the refund needs its own transaction.

## 5. Files

### Backend

| File | Lines | What it does |
|---|---|---|
| `src/services/payment.service.js` | 189-209 | `start()`: same key = same answer. Calls `savePayment()` (106) and `openPage()` (144) |
| | 87-103 | `getPaymentTime()`: 2 more minutes, only for the first start |
| | 162-177 | `waitForPage()`: a second request waits until the first one has the page |
| | 217-231 | `endWithoutMoney()`: failed or cancelled, back to HELD while there is time |
| | 250-275 | `takeMoney()`: confirm or refund, in one transaction |
| | 278-293 | `takeMoneyOrRefund()`: the second transaction when the seats are gone |
| | 305-333 | `settle()`: the only way from a message to a result |
| | 336-368 | `checkOne()` and `checkOpenPayments()`: the job |
| `src/services/bookingLifecycle.service.js` | 60-104 | `takeAgain()`: a late payment takes the seats again |
| | 107-113 | `getEndedAt()`: from when the waiting time counts |
| `src/domain/holdWait.js` | 56-97 | `getWaitUntil()`: reads old bookings and returns until when a user waits |
| `src/adapters/payment/testGateway.js` | 38-116 | Plays the payment company. It refuses to start in production |
| `src/repositories/payment.repository.js` | all | The SQL side of payments and refunds |
| `src/routes/testGateway.routes.js` | all | The buttons of the test page |
| `prisma/migrations/20261215105616_add_payments` | end of the file | The guards: one `PAID` per booking, no money without a `valId` |

### Website

| File | What it does |
|---|---|
| `HoldPanel.jsx` | Message, time left (always visible), pay, try again, release. Line 84 makes the key |
| `BookingResult.jsx` | "We're confirming your payment", "Your seats are booked", refund |
| `FareSummary.jsx` | Fare, service charge, total |
| `TestPaymentPage.jsx` | The test page, without our menu, because the real one has none |
| `SeatPage.jsx` | The waiting time after an unpaid hold |

## 6. Beginner and industrial

Snapshot: [beginner/payment.service.beginner.js](beginner/payment.service.beginner.js)

| | Beginner | Industrial | Why |
|---|---|---|---|
| Result | Passes the same 44 tests | Passes the same 44 tests | The rules are the same. The difference is how easy it is to change them |
| `settle` | One function with about 100 lines and a loop that runs at most twice | `settle`, `takeMoneyOrRefund`, `takeMoney`, `confirm` | Each name says what happens. The loop hid the most important rule |
| Database | Prisma calls everywhere in the service | `payment.repository.js` | The service shows only rules. SQL changes in one place |
| Lock and "read again" | Written twice | `withLock()` once | Nobody can forget the second reading |
| Why money goes back | `if / else if` | The table `REFUND_REASONS` | A new reason is one line |
| Numbers (2, 1, 24) | In the code | In `config/business.js` | One place for business rules |
| The number of another payment | Asks first, then saves | The unique `valId` in the database says no | Between asking and saving, another request could be faster |

**The pattern here is the adapter.** Problem: tests must not depend on another company, and part 2 changes the company. For: the rules do not change in part 2. Against: one more file. The simpler way, `if (isTest)` in the service, would mix test code with the code that handles money.

## 7. Details that are easy to miss

- **The 2 minutes are added to the old end, not to "now".** This way a seat is never blocked for more than 10 minutes, however late you click.
- **The payment service is never asked inside a transaction.** A slow answer would keep a lock and a database connection, and everybody waits.
- **FAILED is not final for money.** A payment service can say "failed" and later "paid". If money is there, it counts.
- **PAID and REFUNDED are final.** So a repeated message changes nothing.
- **A wrong amount keeps the payment open.** The job writes an error every minute until a person looks. Nobody gets a seat, and no money is forgotten.
- **The website makes a new key only after an answer of the server.** After a lost connection it sends the same key, because the first request may have arrived.
- **`navigate(..., { replace: true })` before leaving.** The back button then shows the booking, and not "we are confirming".
- **The wait counts from the real end of a hold,** not from the moment when the job has found it.
- **No table for keys.** The plan had a table `IdempotencyKey`. A column in `Payment` does the same, because the saved payment is already the saved answer (AD-50).

## 8. Tests

| File | What it checks |
|---|---|
| `backend/tests/unit/holdWait.test.js` | 5, 10, 20, 30 minutes, every reset, 2 minutes to the millisecond, midnight in Bangladesh |
| `backend/tests/unit/testGateway.test.js` | First click counts, closing time, not in production |
| `backend/tests/api/payment.test.js` | Start (line 123), result (238), late money (390), job (561), waiting time (638) |
| `frontend/.../BookingPage.test.jsx` | Every message, the key after a lost answer |
| `frontend/.../TestPaymentPage.test.jsx` | Buttons, closing, unknown payment |
| `e2e/tests/payment.spec.js` | A phone: fail, late confirmation, pay, seat is sold |

**How a test catches a bug:** "10 equal confirmations at the same moment" starts `settle()` 10 times with `Promise.all`. Without the second reading after the lock, the second one tries to confirm a paid booking.

**Planted bugs:** 12, one after the other, in a copy of the project. 11 were caught. Bug 10 (the first look for the key is gone) was **missed**: the key is checked a second time in the transaction, so nothing happened while the booking was still held. The test now also repeats the key after the payment. All 12 are caught now. After the correction of the payment time: 3 more bugs (10 minutes from the click, 2 minutes after every try, the page closes too late), all caught.

**Changed older tests:** the waiting time is a new rule, so one test now waits 5 minutes longer. "Never pays for a booking that has lost its seats" expected the error "comes in P5". Now it checks the real rule.

## 9. Not built yet

- SSLCommerz (part 2). Its page must also close 1 minute before the end. I could not check this yet.
- The payout of refunds (P7) and the email with the ticket (P6).
- The test page forgets its payments when the server restarts. Then an open payment becomes "cancelled", and you can try again.
