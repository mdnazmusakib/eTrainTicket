# P5: security review of the payment

Date: 2026-12-15. Branch: `feature/payment`. Requirements: R10.1 to R10.7, R15.2, R17.

**Result:** nobody could change a price, or get a ticket without paying. 33 attacks were tried on a running server. **31 were blocked, 2 showed a weak place.** Reading the code showed 2 more places to make stronger. All 4 are fixed and have tests.

**How it was tested:** the real app on a local test server, with the test database, invented users, and a fake shurjoPay that can lie. The development database, the real sandboxes and other people's servers were not attacked. "Code read" in the table means: checked in the code or with the automatic tests, not with a live attack.

## The question: "Can a hacker change 1000 taka to 1 taka?"

**No.** A hacker can change everything that is in the own browser, so also the price on the screen. But our server never reads a price from the browser.

1. The browser sends only **which** seats: train, coach, seat number. A field like `"totalPaisa": 100` is refused (`backend/src/validators/booking.validator.js:22-25`, `strictObject`).
2. The server calculates the price from its own rates, and saves it with the seats when they are held.
3. "Pay" sends only the name of the company. The amount comes from the database (`payment.service.js:188`, `sumPrice`).
4. The server sends this amount directly to the company. The browser is not in between.
5. Afterwards, our server asks the company: how much did you **really receive**? A different amount, currency or number gives no ticket (`payment.service.js:444-447`).

A changed **answer** only changes the hacker's own screen, like painting another number on your own bank statement.

## Attacks and results

| Attack | Result | Evidence |
|---|---|---|
| Own price in "hold seats", in a seat, or in "pay" | Blocked: 400 | `booking.validator.js:22-25`, `:53` |
| Pay 1 taka at the company | Blocked: no ticket | `payment.service.js:444-447` |
| **Company says "ordered 423, received 1"** | **WEAK, fixed (W1)** | `shurjopay.js:41`, `:155` |
| Pay in another currency | Blocked | `payment.service.js:447` |
| Use the proof of another payment | Blocked | `payment.service.js:444`, `schema.prisma:386` (`valId` unique) |
| Type the "success" address by hand, or send a false message (IPN) | Blocked: we ask the company ourselves | `payment.routes.js:28`, `:43` |
| Pay a shurjoPay payment on our test page | Blocked: 404 | the test page knows only its own payments |
| Read, pay, release or change the booking of another user, also with the user's key | Blocked: 404 | `bookingLifecycle.service.js:155`, `payment.repository.js:14`, `:42` |
| Without login | Blocked: 401 | `middleware/auth.js:13` |
| 20 confirmations at the same time | Blocked: 1 ticket, 0 refunds | `payment.service.js:116`, `:373`, index `Payment_one_paid_key` |
| Pay a paid booking again | Blocked: 409 | `bookingLifecycle.service.js:158` |
| The same key 10 times at once, or for another booking | 1 payment page; keys count only for one booking | `schema.prisma:399` |
| Send the user to another website with the return address | Blocked: always our own page | `payment.routes.js:35` |
| CSRF: another website sends "pay" in the name of the user | Blocked: 401. The login is a header, and a browser never adds it by itself | `middleware/auth.js:13` |
| Find passwords, names or internal errors in answers and logs | Nothing found | `errorHandler.js:43` |
| **100 messages for one payment, without login** | **WEAK, fixed (W2)** | `payment.service.js:468-475` |
| Pay in the last second, or after the end (code read) | Safe: confirmed if the seats are free, or a full refund | `payment.test.js` |
| Pay at both companies (code read) | Safe: the second money goes back | `payment.service.js:165`, `:259`, `paymentCompanies.test.js` |
| Get a refund and keep the ticket (code read) | Not possible: one payment has either a ticket or a refund, saved in one transaction | `payment.service.js:373`, `Refund_paymentId_key` |
| Use the address for real money (code read) | The server does not start | `config/env.js:12` |
| Secrets in the website or in Git (code read) | None. The website gets only the names of the companies | `payment.routes.js:22` |

## What was weak, and what changed

| | Problem | How bad | Fix | Test |
|---|---|---|---|---|
| W1 | For shurjoPay, we compared the amount that we had **ordered**, not the amount that was **received**. A hacker alone could not use it: shurjoPay itself would have to accept too little money and still say "success" | Medium | We compare `recived_amount` (their spelling). Seen in the real sandbox for card, Nagad and internet banking | `gives no ticket when less money was received than ordered` |
| W2 | The addresses for messages need no login and had no limit. Somebody with an own payment could make our server ask the company thousands of times. The company could then block us | Medium | At most 10 per minute for each payment. An honest user never sees an error, and the job still finds the money | `asks the company at most 10 times per minute` |
| W3 | Our test page gives tickets without money. Only `NODE_ENV=production` switched it off. Somebody who forgets this setting online would give away free tickets | High online, none on a PC | It is now also off when `WEBSITE_URL` is not `localhost` | `never offers the test page online, also without NODE_ENV` |
| W4 | A payment page **without HTTPS** on the right company would have been accepted | Low | The page must use the same protocol as the API | `never sends the user to http://...` |

**7 planted bugs** checked these tests. One was not caught at first: with "everybody may pay every booking", the answer was still 404, but a payment started silently. The app was safe, the test was too weak. Now it also looks into the database.

## Is it dangerous that the rules are in the code?

The hold time, the waiting time and the 4 tickets per day are in `backend/src/config/business.js` (lines 97 to 135). **This is safe and normal.**

- The file runs only on the server. The website shows the time, but the server decides. Somebody who changes the clock in the browser gets no second more.
- `.env` is for **secrets** and for things that are **different on each computer**. A rule is neither: it must be the same everywhere, and every change should be visible in Git and checked by tests.
- Knowing the rule "8 minutes" does not help a hacker. Good security must also work when everybody can read the code. This repository is public.

## Still open

| What | Why it matters | When |
|---|---|---|
| `trust proxy` | Online, all users would share one IP address for the limits | P9, needed |
| Real message (IPN) from SSLCommerz | It cannot reach `localhost`, so it is only tested with a fake | P9 |
| SSLCommerz takes the money twice for one payment | The server writes it into the log, but makes no refund by itself | P7, with the refunds |
| A payment with a wrong amount | It gives no ticket and is written into the log every minute, but a person must decide about the money | P7 or P8, a list for the admin |

This review was made by the same assistant that wrote the code. Before real money, an independent person must test it.
