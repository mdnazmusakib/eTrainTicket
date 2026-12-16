# Cancel a ticket and get the money back (P7 part 1)

Covers R21.4, R22.1 to R22.7, R22.9, R22.12 and the rule of R22.10.

## The idea

A passenger cancels a paid ticket. Four things must happen **together**: the ticket is not valid any more, the seats are free, the refund is saved, and an email is saved. When only three of them happen, somebody loses money or a seat.

The money itself goes back later, because a real payment company needs days. So the refund has its own status: `PENDING` ("on its way") and then `PAID`.

## One example

Rahim has a SHOVAN ticket for 371 taka (351 fare + 20 service charge). The train leaves its first station in 3 days.

1. "My bookings" loads `GET /api/bookings`. Each ticket has `cancellation`: 10%, deduction 35.10, back 315.90.
2. Rahim opens "Cancel ticket" and clicks "Send code". `requestCode` saves only the hash of the code, with the number of the ticket, and the simulated SMS shows the code.
3. Rahim types the code. The page sends `{ code, refundPaisa: 31590 }`.
4. `cancel` opens a transaction: check the code, lock the booking, calculate again, compare with 31590, set `CANCELLED`, give seats, quota and daily count back, save the refund and the email.
5. After the transaction, `seats.changed` tells all open seat pages. The seat is white again for everybody.
6. A job looks every minute for refunds that are 10 minutes old. It tells the (simulated) payment company to pay, sets `PAID`, and saves the second email.

## Files

| File | What it does |
|---|---|
| `backend/prisma/migrations/20261216060000_add_cancellation/` | new columns, the status of a refund, and checks in the database |
| `backend/src/config/business.js` | `REFUND_SLABS`: the limits and percentages as a table |
| `backend/src/domain/refundPolicy.js` | the calculation. No database and no clock inside |
| `backend/src/services/refund.service.js` | the three actions: `requestCode`, `cancel`, `payDue` |
| `backend/src/repositories/refund.repository.js` | the questions to the table `Refund` |
| `backend/src/adapters/refund/simulatedRefund.js` | stands for the payment company. A real one can replace it |
| `backend/src/lib/messages.js` | the SMS and the two emails |
| `frontend/src/features/booking/CancelPage.jsx` | the page with the amount, the code and the rules |
| `frontend/src/features/booking/BookingRow.jsx` | the link "Cancel ticket", or why it is not possible |

## The calculation: `getCancellation`

```js
const slab = REFUND_SLABS.find(({ fromHours }) => msLeft >= fromHours * HOUR_MS);
```

The table goes from 48 hours down to 6. `find` takes the **first** row that fits, and this is always the cheapest one. `>=` is important: exactly 48 hours is still the 10% row (BR-38). No row fits below 6 hours, so `slab` is `undefined`, and the answer is `TOO_LATE`.

```js
Math.min(basePaisa, Math.max((basePaisa * percent) / 100, minimum))
```

Read it from the inside: the percentage, but at least the minimum, but never more than the fare. It runs for each seat.

## The service, beginner and final version

The simple version is in `beginner/refund.service.beginner.js`. It does the same steps one after the other. I ran the **same 38 tests** with both: the simple one failed 6 of them, the final one passes all.

| Problem | Beginner version | Final version | What it prevents |
|---|---|---|---|
| An error in the middle | Each step is saved alone. If the refund fails, the ticket is already gone | One transaction: all steps, or nothing | A passenger without a ticket and without money |
| The time goes on while the user types | Checked once, at the beginning | Checked again after the lock | A refund for a limit that is already over |
| One payout fails | The loop stops, and all others wait | `try/catch` around each refund. The next run tries again | One problem blocks everybody |
| Two servers run the job | Both set `PAID`, and both save an email | `UPDATE ... WHERE status = 'PENDING'`: only one server changes the row and saves the email | Two emails, or an error |
| Two refunds for one booking | The second email breaks the unique rule, and the refund stays open | `skipDuplicates`: the email comes once, both refunds are paid | A refund that is never finished |

## Four details that are easy to miss

**The amount from the page is compared, never paid.** The server always calculates itself. Somebody who sends `refundPaisa: 9999999` gets "The refund has changed", and not the money. The number only says what the user has **seen**.

**A changed amount does not use up the code.** The error is thrown inside the transaction, so everything rolls back, and the code still works. The page loads the new amount, and the user decides again.

**First the company, then our row.** When the server stops between the two, the refund is still `PENDING`, and the next run asks the company again **with the same refund number**. A real company pays one number only once. This is called **idempotent**. The other way round, our database would say `PAID`, and the money would never go.

**The time counts from the first station** (decided by Sakib). Somebody who gets on 3 hours later has the same limits as everybody else. So the page shows the station and the time.

## Security

- All questions have the user id inside. The ticket of somebody else answers 404, like a ticket that does not exist.
- The code is bound to one ticket and one action. A code for ticket 9 does not cancel ticket 10, and does not change a phone number.
- 5 wrong tries end a code, and there are at most 3 codes in 10 minutes.
- The SMS says what the code does and how much money comes back, so nobody can be talked into sharing it without seeing this.

## The tests

| File | Framework | What it checks |
|---|---|---|
| `backend/tests/unit/refundPolicy.test.js` | Jest | every limit exactly, and 1 millisecond later; every class; the minimum; never more than the fare |
| `backend/tests/api/cancellation.test.js` | Jest + Supertest | all steps with the real database, 10 cancellations at the same moment, the payout and the emails |
| `frontend/src/features/booking/CancelPage.test.jsx` | React Testing Library | what people see, also when the amount changes |
| `e2e/tests/cancel.spec.js` | Playwright | buy, cancel and get the money in a real browser, while a second user watches the seat |

In `cancellation.test.js`, the clock is a variable (`currentTime`). `goTo(6)` means "exactly 6 hours before the train leaves". So no test waits, and none depends on today's date. The payment company is a fake (`payBack: jest.fn()`), so a test can let it fail.

Example for Arrange, Act, Assert, the test "gives one refund for 10 cancellations at the same moment":

1. **Arrange:** buy 2 seats and ask for a code.
2. **Act:** send the same cancellation 10 times with `Promise.all`.
3. **Assert:** one answer is 200, none is 500, the table has one refund, and the daily count is 0 and not below.

## Other changes in this task

- `/email` shows only emails that were really sent. "Not sent yet" and failed ones are gone, and so is the endpoint `GET /api/emails/waiting`.
- `/sms` also shows only the last 3 days.
- `SubmitForm` has `look`: `normal`, `danger` (red, nobody can undo it) and `quiet` (the less important button).
- Refunds from P5 that are still "on its way" are paid by the same job.

## Not in this part

- The organizer cannot mark a holiday train yet (P8). The rule already works.
- Refunds at the counter come in P8 (R22.8).
- When the railway cancels a train (R22.11): P7 part 2.
