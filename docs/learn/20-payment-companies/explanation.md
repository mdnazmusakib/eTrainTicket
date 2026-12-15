# P5 part 2: two real payment companies, SSLCommerz and shurjoPay

Branch: `feature/payment`. Requirements: R10.1, R10.3 to R10.5, R10.7, R5.5. Rules: BR-11, BR-15. Setup guide: [payment-sandboxes.md](../../setup/payment-sandboxes.md).

## 1. The idea

In part 1, our own test page took the "money". Now the user chooses a real company, like on big ticket sites. **The rules of part 1 did not change.** Only new adapters were added. This is the reward for the adapter: each company speaks its own language, and our payment service hears only one.

## 2. New words

| Word | Meaning |
|---|---|
| Sandbox | A practice copy of a payment company, without money |
| Token | A short-lived ticket for an API. You show name and password once, and then only the token (shurjoPay: 15 minutes) |
| IPN | "Instant Payment Notification": the server of the company sends a message to our server |
| Risk level | SSLCommerz thinks that a card may be stolen. The money came, but it is better to give it back |
| `303` | An HTTP answer: "look at this other address with a normal GET" |
| Schema check at the border | We check an answer from outside before we use it, like input from a user |

## 3. One example from start to end

Rahim holds one seat and chooses shurjoPay.

1. The website asks `GET /api/payments/providers` and shows the companies that have settings.
2. Click: `POST /api/bookings/9/payments` with `{ "provider": "SHURJOPAY" }` and an idempotency key.
3. The service saves a `Payment` with the company. Then `createSession()` logs in, gets a token, and asks for a page.
4. shurjoPay answers with the page **and with its own number** (`NOK...`). We save it as `reference`. Later, shurjoPay knows only this number.
5. Rahim pays. His browser comes back to `/api/payments/<tranId>/return/success`.
6. We do not believe the word "success". `settle()` asks shurjoPay. Code `1000`, our number, our amount, BDT: the booking is confirmed.
7. The answer `303` sends the browser to the page of the booking.

## 4. What we send about the user, and why

Only what the company requires. The NID is never sent, and nothing of this is written into a log.

| SSLCommerz | shurjoPay | What we send | Why they want it |
|---|---|---|---|
| `store_id`, `store_passwd` | `username`, `password` → `token`, `store_id` | from `.env` | Who gets the money |
| `tran_id` | `order_id` | our `tranId`, random | We find the payment again |
| `total_amount`, `currency` | `amount`, `currency` | price of the booking, BDT | What to take |
| `success_url`, `fail_url`, `cancel_url` | `return_url`, `cancel_url` | our addresses | Where the browser comes back |
| `ipn_url` | (no such field) | only when we are online | Message from server to server |
| `cus_name`, `cus_email`, `cus_phone` | `customer_name`, `_email`, `_phone` | the **real values of the user** | Receipt, questions, stolen cards |
| `cus_add1`, `cus_city`, `cus_country` | `customer_address`, `_city`, `_country` | `Online ticket`, `Dhaka`, `Bangladesh` | Required. A train ticket has no address, and we never ask for one |
| (no such field) | `client_ip` | IP address of the user | Stolen cards. "Optional" in their documentation, but the server fails without it |
| `product_name`, `product_category`, `product_profile`, `shipping_method` | `value1` | train and number of seats | What was sold. Nothing is shipped |

**Rule for later projects:** send what is required and true. Where a required field makes no sense, use one fixed, honest value for everybody. Do not invent personal data.

## 5. The differences between the two, hidden by the adapters

| | SSLCommerz | shurjoPay |
|---|---|---|
| Login | with every request | first a token |
| We ask with | our number | **their** number |
| One payment can have | many tries, so a list | one result |
| Proof | list of tries, then a second check with `val_id` | one answer |
| "Nobody has tried" | an empty list, or `UNATTEMPTED` | code `1068` (not in the documentation) |
| Cancelled | `CANCELLED` | code `1061` (the documentation says `1002`) |
| Risky payments | `risk_level` | says nothing about it |

**What the real sandbox taught us.** We tried it, and it was different from its documentation in four places: the two codes, the IP address, and a failed payment that also has a "received amount". Somebody who looks only at the amount would give a ticket for a failed payment. So: read the documentation, then try the sandbox, and copy what you see into the fake server of the tests.

## 6. What happens when something goes wrong

| What happens | What we do |
|---|---|
| The company is down when the user clicks | The payment ends as `NOT_STARTED`, the seats stay held, the user can choose the other company |
| The user opens SSLCommerz, goes back and chooses shurjoPay | `leaveOtherCompany()` asks SSLCommerz first. Nobody has paid there: the old one is closed, the new one opens |
| ... but the first payment is still being checked | Refused: "Please wait a moment, and do not pay twice" |
| ... and he still pays on both pages | One pays for the booking, the other one gets a full refund |
| Risky payment | No ticket, full refund `RISKY_PAYMENT`. While there is time, another card works |
| Somebody types `/return/success` by hand | We ask the company. No money, no ticket |
| Money comes after "cancelled" | The job asks for one more hour |
| An unknown code | Counts as "not ready". We ask again, and never guess |
| A company sends another address as its page | Refused. We never send our users to an unknown website |

## 7. Beginner and industrial version

The beginner versions are in `beginner/`. Both pass the same tests (SSLCommerz 29, shurjoPay 15).

| Beginner | Industrial | Why |
|---|---|---|
| The same 12 lines for "log in" twice, and for "ask" in every function | `companyApi.js`: `ask`, `check`, `checkPage` once for both companies | A forgotten time limit in one copy would let a user wait forever |
| `if (!answer.token)` for single fields | Zod describes the whole answer | An amount that is missing is found at the border, not later as `NaN` |
| A chain of `if / else if` for the codes | A table `MEANINGS` | A new code is one line, and the differences from the documentation have a comment |
| `Math.round(x * 100)` in the middle | `toPaisa()` with the reason | `19.99 * 100` is `1998.9999999999998` |
| Fixed text in the function | `NO_ADDRESS`, `getAddresses()` | Both companies get the same values |

**Pattern: Adapter.** Problem: two companies with different APIs. Simpler alternative: `if (provider === ...)` inside the payment service. With two companies this would already be in five places. `createPaymentGateways()` is a plain object (name → adapter). It is not a class or a "factory" framework, because an object is enough.

## 8. Files

| File | Lines | What |
|---|---|---|
| `backend/src/adapters/payment/companyApi.js` (new) | 26, 65, 74 | `ask`: HTTP with a time limit. `check`: the answer has the right form. `checkPage`: really a page of this company |
| | 91, 97, 105 | `toPaisa`, `NO_ADDRESS`, `getAddresses` |
| `backend/src/adapters/payment/sslcommerz.js` (new) | 17, 91, 137 | Table of the results, `createSession`, `findResult` |
| `backend/src/adapters/payment/shurjopay.js` (new) | 17, 93, 99, 136 | Table of the codes, `logIn`, `createSession`, `findResult` |
| `backend/src/adapters/payment/createPaymentGateways.js` (new) | 19 | Only companies with settings. The test page never in production |
| `backend/src/services/payment.service.js` | 90, 100 | List of the companies, and asking the company of this payment |
| | 152, 259 | No second page while the first one may be paid. Leaving a company |
| | 403, 468, 486, 506 | Risky money goes back. A message from outside, with a limit. The browser is back. The job |
| `backend/src/routes/payment.routes.js` (new) | 22, 28, 43 | List, return of the browser, message of the company |
| `backend/src/config/env.js` | 12, 42, 48 | Only sandbox addresses. All lines of a company, or none |
| `backend/src/repositories/payment.repository.js` | 38, 67, 90 | Open payment elsewhere, payments to check, data for the company |
| `backend/prisma/schema.prisma` | 364, 378, 383, 412 | Company, `provider`, `reference`, reason `RISKY_PAYMENT` |
| `frontend/src/features/booking/PaymentMethods.jsx` (new) | all | The choice, with real radio buttons |
| `frontend/src/features/booking/HoldPanel.jsx` | 73, 100, 107 | New key for another company, and the choice in the request |
| `frontend/src/api/apiClient.js` | 44 | Keeps the headers of the caller |

**New packages:** none. `fetch` is part of Node.js.

**Database:** two migrations, `add_risky_payment_refund` and `add_payment_provider`. All old payments get the company `TEST`, because only our test page existed.

## 9. The tests

- **`fakeSslcommerz.js` and `fakeShurjopay.js`** are small, real HTTP servers inside the test. So the test also checks the address, the headers and the JSON. A mock of `fetch` would accept a wrong field name.
- **The fake is as strict as the real one.** It refuses a request without `client_ip`, because the real one fails.
- **`paymentCompanies.test.js`** runs the whole way: click, page, browser comes back, database.
- **A real bug was found by a website test:** `apiRequest` threw away the headers of the caller when it sent a body. The idempotency key would have been lost, and a double click could start two payments.
- **The browser test** had waited for the words "TEST PAGE". Our new choice "Test page" was the same text for Playwright, so the test was too early. Now it waits for the whole sentence.
- **Not tested with the real company:** SSLCommerz, because its sandbox was down. Its adapter follows the official documentation, version 4.

## 10. After the security review (2026-12-15)

Four places became stronger. All attacks and reasons: [P5-payment-security-review.md](../../qa/P5-payment-security-review.md).

- Compare the money that was **received**, not the money that was ordered.
- An address without login needs a limit, when it makes our server work for others.
- A dangerous thing (the test page) must not depend on one setting that somebody can forget.
- A test for "not allowed" must also look into the database, not only at the answer.

## 11. When a company is down (2026-12-15)

Sakib saw `TimeoutError` and `ECONNRESET` in the terminal. Both were problems of the network, and the app handled them. Four things became better.

| What | File | How |
|---|---|---|
| Clear log | `adapters/payment/companyApi.js`: `ask` | No answer is a `NoAnswerError` with one sentence. Every other problem keeps its long error, because it can be a bug of ours |
| Clear message for the user | `lib/errors.js`: `PaymentNotStartedError` | It names the company and says what to do |
| Pause of 2 minutes (BR-50) | `lib/companyPause.js`, `payment.service.js`: `listProviders`, `start` | After 2 tries without an answer. The website shows "Not available right now" and looks again every 30 seconds |
| Redis stays connected | `lib/redis.js` | A small signal (`PING`) every minute. After a cut, the log says "Redis is connected again." |

**New word: circuit breaker.** Like the fuse in a house: after a problem it switches off for a moment, and then one careful try shows if everything is fine again.

**Why only one version of the code:** a beginner version of `companyPause.js` would be almost the same.

**Why 500 does not count as "down":** one strange request can cause it. Then one user could switch off the company for everybody.

**Why never all companies:** the user could not even try. Then the hold would count as unpaid, although it was not the fault of the user.

## 12. Questions to check yourself

1. Why do we ask the company, although the browser came back to `/return/success`?
2. Why must the website make a **new** key when you choose another company?
3. Why does the `Payment` row save the company, and not only the booking?
4. What happens if shurjoPay invents a new code tomorrow?
