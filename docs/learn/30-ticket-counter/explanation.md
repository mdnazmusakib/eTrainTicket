# Task 30: ticket counter (P8 part 3)

Date: 2026-12-16. Requirements: R1.8, R1.9, R22.8, and the counter side of R4.1, R4.3 and DB5. Rules: BR-06, BR-08, BR-38, BR-39.

## 1. What it does

Counter staff sells tickets to people who come to the station. The customer needs no account. They give their name, phone number and NID, and pay in cash.

| Page | Address on the website | API |
|---|---|---|
| Sell tickets | `/counter` | `GET /api/counter/trips`, `GET /api/counter/trips/:tripId/seat-map`, `POST /api/counter/sales` |
| Print a ticket | `/counter/sales/:id` | `GET /api/counter/sales/:id` |
| Refunds | `/counter/refunds` | `POST /api/counter/tickets/find`, `/cancel`, `/pay-refund` |
| Today's sales | `/counter/sales` | `GET /api/counter/sales` |

Only the role COUNTER_STAFF can use them.

## 2. One table for both kinds of bookings

A counter ticket is a row in `Booking`, like an online ticket. The new column `channel` says ONLINE or COUNTER.

| | ONLINE | COUNTER |
|---|---|---|
| Who travels | `userId` (an account) | `customerName`, `customerPhone`, `customerNid` |
| Who sold it | nobody | `soldById` (the staff member) |
| Payment | SSLCommerz, shurjoPay or the test page | `CASH`, paid at once |

Because it is the same table, the seat map, "Verify ticket" and the cancelled train work without a second version.

The database refuses a mixture: an online booking without an account, or a counter booking without an NID (`Booking_channel_check` in the migration). Prisma cannot write this rule, so it is in the migration by hand.

One small function, `getPassenger` in `domain/bookingDetails.js`, answers "who travels?" for both kinds.

## 3. One limit of 4 tickets for both

The table `DailyTicketCount` has one row for each **NID and day**, not for each account. The website and the counter add to the same row. So 4 online means 0 at the counter, 4 at the counter means 0 online, and 2 + 2 is also the end.

**Example at the same moment.** A person has 0 tickets. They click "3 seats" online, and at the same moment a friend buys 3 seats at the counter with the same NID.

1. The first request adds 3 to the row. The row is locked now.
2. The second request must wait.
3. The first one is finished: the row says 3.
4. The second one asks: is 3 + 3 at most 4? No. It gets 409 `DAILY_LIMIT`, and nothing is saved.

**The two forms of an old NID.** An old NID has 13 digits. Many people write it with the year of birth in front: 17 digits. `toPersonKey` (`domain/nid.js`, line 17) takes the year away, so both count as one person.

**What we cannot see:** a new smart card has 10 other digits. Only the NID server of the government knows that both cards belong to one person.

## 4. The shared part: `seatSale.service.js`

Before this task, all checks of a sale were in `booking.service.js`. The counter needs the same checks. I moved them into one service, and both use it.

| Line | Function | What it does |
|---|---|---|
| 99 | `planSale` | reads the trip, checks the time and the seats, and calculates the price |
| 206 | `takeSeats` | takes the seats in the transaction, with all locks |
| 260 | `insertBooking` | saves the booking with its seats |
| 295 | `withSeatLock` | the short lock in Redis, before the database |

**Problem that this solves:** two copies of a rule become different some day. Then one person has 8 tickets. **Simpler alternative:** copy the code. It is faster to write, but every later change must be made twice.

The locks in `takeSeats` always come in the same order: trip (line 210), coaches (223), count of the NID (235), quota. If the website and the counter used another order, they could wait for each other forever (a deadlock).

Only two rules are different, and both are in `config/business.js`:

| | ONLINE | COUNTER |
|---|---|---|
| `SERVICE_CHARGE_PAISA` | 20 taka | 0 |
| `SALES_CLOSE_MINUTES` | 30 minutes before | until the train leaves |

## 5. Selling: `counter.service.js`

`sell` (line 82), step by step:

1. `planSale(choice, 'COUNTER')`: can this be sold, and what does it cost?
2. `expireOverdue` (line 89): old holds whose time is over must not stop this customer.
3. `saveSale` (line 36), all in **one transaction**: take the seats, save the ticket as CONFIRMED with its PNR, save the cash.
4. `events.emit('seats.changed')`: all open seat pages show the seats in orange.

There is no hold of 8 minutes: the customer stands there and pays at once.

**What if the answer is lost, and the staff member clicks again?** Nothing is sold twice. The seats are taken by the first click, so the second one gets 409 `SEAT_TAKEN`. The page then says: look at your sales of today.

## 6. Refund: `counterRefund.service.js`

| Line | Function | What it does |
|---|---|---|
| 40 | `read` | finds the ticket. **PNR and NID must both fit.** A wrong PNR and a wrong NID get the same answer |
| 91 | `cancel` | the customer does not want to travel: the rules of 10% to 75% |
| 130 | `payWaiting` | the railway has cancelled the train: 100% |

**Two staff members, one ticket.** `cancel` locks the booking first (line 95), and then reads it again. The second one waits, reads "cancelled", and gets 409. `payWaiting` uses another way: one UPDATE with the question `status = 'PENDING'` inside. Only one of two UPDATEs finds such a row.

**Why does the job not pay these refunds?** Online, a job pays after 10 minutes. But a job cannot hand over cash. So `findDueRefunds` leaves out `CASH`, and the refund stays PENDING until a person has paid.

**Why POST to find a ticket, and not GET?** With GET, the NID would be in the address. Addresses are written into logs and into the history of the browser.

## 7. Beginner version and final version

Beginner version: `docs/learn/30-ticket-counter/beginner/counter.service.beginner.js`.

It looks first (`findFirst`, `findUnique`) and writes later, step by step and without a transaction. I ran the same tests on both. The beginner version passed all except 4:

| Test that failed | What happened |
|---|---|
| website and counter at the same moment | **one NID got more than 4 tickets.** Both read "0" before one of them wrote |
| one seat, three buyers at the same moment | nobody got the seat twice, because the database refused it, but the page showed an error 500 |
| two staff members, one refund | an error 500 in place of a clear answer |
| the station has no seats left | the sale was refused, but the ticket was already counted for the NID |

With the final version, all pass.

| | Beginner (lines) | Final (lines) | Why |
|---|---|---|---|
| Limit of 4 | reads the number, then writes it (118 to 136) | one question that checks and adds (`seatSale` 235) | nobody can come in between |
| Error in the middle | a part stays saved | nothing is saved (`counter` 93) | one transaction |
| Checks of the sale | a second copy (62 to 165) | shared with the website (`counter` 83) | one place for each rule |
| Refund | checks before the lock (297) | lock, then check again (`counterRefund` 95) | two staff members |
| Files | one for everything | sale and refund | each file has one job |

## 8. The website

The pages for the search and the seats are the same for passengers and for staff. `useSalesArea.js` looks at the address: under `/counter`, the links and the data come from the counter. Only the last step is different: `CustomerForm.jsx` in place of "Continue".

`TicketCard.jsx` is the ticket to print, for both. `AmountList.jsx` shows amounts with a sum. Three pages use it now.

## 9. Personal data

- After the sale, NID and phone show only the last 4 digits, also for staff.
- The browser must not suggest the numbers of the last customer (`autoComplete="off"`).
- The admin page shows `r***@example.com`.

## 10. Tests

| File | Type | What it checks |
|---|---|---|
| `tests/unit/counter.test.js` | unit | NID forms, price without 20 taka, closing time, hidden numbers |
| `tests/api/counter.test.js` | API with a real database | roles, sale, the limit in both directions, the same moment, refunds, cancelled train, today's sales |
| `src/features/counter/counter.test.jsx` | website | the whole sale, a "no" of the server, refunds, cash of today |
| `e2e/tests/counter.spec.js` | browser | the whole way on a phone |

**Planted bugs:** 10 mistakes, one at a time in a copy of the project. In the first run, the tests missed two: the job that tries to pay cash, and a page that also sends an online booking. I made these two tests stricter, and now all 10 are found. One bug let the counter count alone, so a person could buy 4 + 4.

## 11. Questions for you

1. Why is the limit saved for the NID, and not for the account?
2. Why does the counter not need a hold of 8 minutes?
3. Why must a refund after a cancelled train wait for a person?
4. What could go wrong if the website and the counter each had their own checks?
