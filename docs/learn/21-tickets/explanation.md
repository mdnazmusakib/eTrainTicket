# P6 part 1: the ticket

Branch: `feature/tickets`. Requirements: R11.1, R11.4 (purchase email), R19.1 to R19.3, R21.3. Rules: BR-14, BR-26, BR-28, BR-32, BR-50. Part 2 adds the feedback email and the train rating.

## 1. The idea

After the payment you need something in your hand. It must be **easy to check and impossible to invent**. So every paid booking gets a secret number, the **PNR**. The ticket shows it as text and as a QR code. Anybody who is logged in can ask our website: "is this ticket real?"

The paper itself proves nothing, because everybody can print paper. **Only the answer of the server counts.**

## 2. New words

| Word | Meaning |
|---|---|
| PNR | The secret number of a booking, here 10 random letters and numbers |
| QR code | A picture of a text. Here the text is a link to our check page |
| Masking | Show only a part of a private number: `******7890` |
| Outbox | A table with emails that must go out. First save, then send |
| Keyset pagination | "Give me 10 rows after this one", and not "give me page 2" |
| `FOR UPDATE SKIP LOCKED` | "Lock one row for me. If somebody has it already, take the next one" |

## 3. One example from start to end

1. Rahim pays. `takeMoney()` calls `transition(booking, 'CONFIRMED')`.
2. In the **same transaction**, `giveTicket()` creates the PNR `K7M2XW9QTB` and saves a row in `EmailOutbox`. Both are saved, or nothing.
3. Less than a minute later, the job calls `sendDue()`. It takes the row, writes the text, and sends the email.
4. Rahim opens "View ticket". The QR code contains `http://localhost:5173/verify-ticket?pnr=K7M2XW9QTB`.
5. Karim, the ticket examiner, scans it with the phone. The page opens. Karim is not logged in, so the login comes first, and then the **same** address again.
6. The page fills in the PNR and sends `GET /api/tickets/K7M2XW9QTB`.
7. The server finds the booking: CONFIRMED, and the arrival is in the future. Answer: `VALID`, with train, seats, name, and the last 4 digits of NID and phone.

## 4. What happens when something goes wrong

| What happens | What the code does |
|---|---|
| The mail server is down | The ticket is valid. The email is tried again after 1, 5, 15, 60 and 240 minutes |
| Two servers run the job at the same moment | `SKIP LOCKED`: each takes another row |
| The server stops while it sends | The time of the next try was saved **before**, so it is tried again. Very rarely, the same email comes twice |
| One address is wrong | Only this email waits. The next one goes out |
| Somebody types numbers to find a real PNR | More than a thousand million million numbers, and only 30 checks per minute |
| Somebody changes one letter on the paper | `FAKE` |
| The ticket was cancelled after printing | `CANCELLED` or `REFUNDED`, because the server looks at the booking of now |
| The next check fails after a "real" one | The old "real" goes away. A wrong "real" would be dangerous |

## 5. Files

### Backend

| File | Lines | What it does |
|---|---|---|
| `prisma/migrations/20261215170000_add_pnr_and_email_outbox` | all | New columns and table. Old paid bookings also get a PNR. The guard: **no CONFIRMED booking without a PNR** |
| `src/lib/pnr.js` | 21-26 | `createPnr()`: 10 random bytes, each one becomes one of 32 signs |
| `src/domain/bookingDetails.js` | 9-37 | `describeBooking()`: train, times and seats, once for the page, the check and the email |
| | 40-52 | `maskNumber()`, `describePassenger()` |
| `src/services/bookingLifecycle.service.js` | 125-134 | `giveTicket()`: saves the email and returns the PNR |
| `src/services/ticket.service.js` | 43-58 | `check()`: the answer to "is it real?" |
| `src/routes/ticket.routes.js` | 20 | Login, then 30 per minute, then the form of the PNR |
| `src/repositories/emailOutbox.repository.js` | 27-45 | `takeDueEmail()`: lock one row, count the try, save the next time |
| `src/services/emailOutbox.service.js` | 45-68 | `send()`: one email, and what happens after an error |
| | 71-83 | `sendDue()`: at most 50 emails in one run |
| `src/services/booking.service.js` | 359-373 | `listPast()`: 10 rows after the last one |
| | 381-400 | `list()`: open, upcoming, past |
| `src/repositories/booking.repository.js` | 288-356 | The three questions to the database |
| `src/lib/messages.js` | 64-95 | `ticketEmail()`: the text of the email |

### Website

| File | What it does |
|---|---|
| `features/ticket/TicketPage.jsx` | The ticket with the QR code, also for paper |
| `features/ticket/VerifyTicketPage.jsx` | The PNR is in the address, so a scan starts the check |
| `features/ticket/CheckResult.jsx` | The five answers. Always text and a sign, never only a color |
| `features/booking/MyBookingsPage.jsx` | Message for unpaid seats, upcoming, past |
| `features/booking/PastBookings.jsx` | "Show more": each part loads the one after it |
| `features/booking/OpenBooking.jsx` | "Complete your payment" with the time |
| `features/search/useNames.js` | `CGP` becomes `Chattogram`, in one place |

**New package:** `qrcode.react` 4.2.0 (licence ISC, no other packages). It draws the QR code as SVG, so it is sharp on paper. The code is made in your browser. A website that makes QR codes would see every PNR.

## 6. Line by line: the most important code

### `createPnr()`

```js
Array.from(randomBytes(PNR_LENGTH), (byte) => SIGNS[byte % SIGNS.length])
```

- `randomBytes(10)` asks the operating system for 10 numbers from 0 to 255 that nobody can predict. `Math.random()` can be predicted.
- `byte % 32` makes a number from 0 to 31, and that is the position in `SIGNS`.
- **Why exactly 32 signs?** 256 / 32 = 8 without a rest. With 30 signs, the first 16 would come more often, and guessing would be easier.

### `takeDueEmail()`

```sql
SELECT id, attempts FROM "EmailOutbox"
WHERE status = 'PENDING' AND "sendAfter" <= now
ORDER BY "sendAfter", id
LIMIT 1
FOR UPDATE SKIP LOCKED
```

- `WHERE`: only emails that wait and whose time has come.
- `LIMIT 1`: one at a time. A problem with one email does not touch the others.
- `FOR UPDATE`: the row is ours until the end of the transaction.
- `SKIP LOCKED`: a second server does not wait for our row.
- Then we save `attempts + 1` and the time of the next try, and the transaction ends. **The email is sent after that**, because sending can take seconds, and no lock should wait for another company (the same rule as in the payment).

### "10 rows after this one"

```js
OR: [
  { arrivalAt: { lt: after.arrivalAt } },
  { arrivalAt: after.arrivalAt, id: { lt: after.id } },
]
```

Two journeys can arrive in the same minute. The second line decides by the id, so no row is lost and none comes twice.

## 7. Beginner and industrial

Snapshot: [beginner/emailOutbox.service.beginner.js](beginner/emailOutbox.service.beginner.js)

| | Beginner (lines 7-34) | Industrial | Why |
|---|---|---|---|
| Tests about the email | 3 of 8 pass | 8 of 8 pass | The simple version works only when nothing goes wrong |
| Which emails? | Reads all waiting emails (10-12) | Takes one, with a lock | Two servers would send everything twice |
| An error while sending | Nobody catches it (25). The emails behind it wait too | `try / catch` for each email | One wrong address must not stop the others |
| Next try | Every minute, for ever | 5 more tries with longer waits | A broken server should not be asked 1,440 times a day |
| What went wrong? | Nobody knows | `attempts`, `lastError`, `FAILED` | You can look into the table |
| Kinds of emails | One, written into the loop | The table `WRITERS` | Part 2 adds one line for the feedback email |

**The pattern here is the outbox.** Problem: the booking is in the database, and the email goes through another company. No transaction can contain both. For: nothing is forgotten, and a broken mail server never stops a booking. Against: one more table, and the email comes up to a minute later. The simpler way, `await mailer.send()` after the payment, loses the email when the server stops in between.

The other new files (check, ticket page) would look almost the same in a beginner version, so they have only one version.

## 8. Details that are easy to miss

- **`FAKE` is an answer with status 200, not an error 404.** The user asked a question and gets the answer.
- **The limit is counted before the form is checked.** So wrong numbers count too.
- **The PNR never has 0, 1, I or O.** Nobody can mix them up on paper.
- **Released holds stay in the database.** The waiting time (BR-32) and late payments (BR-15) need them. Only the list hides them.
- **`arrivalAt` is saved in the booking.** Before, it was calculated from the timetable each time. But the database cannot sort by something that only JavaScript knows.
- **Printers leave out background colors.** The white seat number would be white on white, so the paper has black text with a line around it.
- **The footer "Not an official ..." stays on the paper.** Nobody should take it for a real ticket.

## 9. Tests

| File | What it checks |
|---|---|
| `backend/tests/unit/pnr.test.js` | 2,000 PNRs: form, never twice, all 32 signs on every place |
| `backend/tests/api/ticket.test.js` | PNR (line 119), check (139), lists (283), email (425) |
| `backend/tests/integration/bookingRules.test.js` | The database refuses: paid without a PNR, the same email twice |
| `frontend/.../ticket.test.jsx` | Ticket page, the five answers, guest, wrong PNR |
| `frontend/.../MyBookingsPage.test.jsx` | Message with time, lists, "Show more" |
| `e2e/tests/ticket.spec.js` | A phone: pay, ticket, paper, email, list, and a second user who checks it |

**How a test catches a bug:** "is tried again when the server stopped in the middle of a try" gives the app a mail server that never answers. The test then moves the clock by one minute and expects the email. Without the saved time of the next try, it would never come.

**Planted bugs:** 26, one after the other, in a copy of the project. 25 were caught. Bug 26 (the email is saved outside of the transaction) only made the test run very slow, until it was stopped after 110 seconds: the email waited for the locked booking, and the booking waited for the email. No test named the reason. The new test "saves no ticket email when the ticket itself is not saved" in `bookingRules.test.js` now does. All 26 are caught.

## 10. Try it yourself

```powershell
# A PNR that does not exist. Without a login the answer is 401.
curl.exe -i http://localhost:3000/api/tickets/K7M2XW9QTB
```
