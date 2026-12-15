# Test report: P0 to P4

Date: 2026-12-15. Code: `dev`, commit `aeec923`. Tester: Claude.

## 1. Result

**59 of 71 checks passed. No critical and no high problem.** The 12 failed checks are 8 findings: 3 medium, 5 low. Nothing is fixed yet.

Double booking, the limit of 4 tickets, the exact end of a hold, and access to bookings of other people: all attacks failed, as they should.

## 2. How I tested

- The real app over HTTP, and a real browser (Chromium). Only the database `etrain_test`, only fictional people.
- The server had a clock that I could set. So "exactly 8:00.000 minutes" is really tested, without waiting.
- The normal rate limits were on in the API checks, but I set the counters back to zero between checks. The browser checks ran without limits, like all browser tests.
- Some expected results are my own opinion as a tester, not a requirement of the project. This is true for all findings below except number 2 and parts of 3.
- Two checks were wrong at first (AUTH-13 used a number that is too long, LIVE-03 opened 100 connections at once: 14 failed with connection errors, probably because of the slow PC, so it looked like a limit). I corrected the checks, not the app.

Also run on this day: backend tests (569 of 570, and the last one after a fix of its setup), website tests 151 of 151, browser tests 13 of 13, tests with the real Redis 25 of 25.

**Not tested:** many users for a long time (load test, P9), other browsers than Chromium, a real phone, a real screen reader, real emails, the website online (P9).

## 3. Findings

| # | Severity | Problem | Checks | Proposed fix |
|---|---|---|---|---|
| 1 | Medium | One user can keep the same 4 seats without paying: hold, start the payment, let it end, hold again. 71 minutes in a row in the test, and it could go on. The rules do not forbid it. | BOOK-21 | Needs a decision. For example: after 2 unpaid holds on one trip, wait 30 minutes before the next hold on this trip. |
| 2 | Medium | "My bookings" does not change while it is open. It still says "Held for you" after a release in another tab. It reads the status only when it opens, so the end of a hold does not show either. | UI-17 | Load again when the user comes back to the tab, and when the first hold ends. |
| 3 | Medium | Screen readers: every page has the same title in the browser tab, and after a click on a link the focus stays at the old place. | UI-08, UI-16 | One small component that sets the title and moves the focus to the heading. |
| 4 | Low | A broken link to a booking or to the seats says only "Some fields are not correct." and shows no way on. | UI-12, UI-13 | The text "This link is not complete" with a link to the search, as the seat page already has for a missing station. |
| 5 | Low | A reload of the seat page forgets the chosen seats. Nothing is lost on the server, because they are not held yet. | UI-05 | Keep them in `sessionStorage`, or accept it. |
| 6 | Low | No limit for live connections of one user (40 of 40 accepted), and none for `POST /api/auth/refresh` (200 tries in one minute). | LIVE-03, GEN-06 | At most 10 live connections per user, and 30 refreshes per minute per address. |
| 7 | Low | An unknown API address answers with an HTML page, not JSON. Private answers have no `Cache-Control: no-store`. | GEN-02, GEN-05 | Two small middlewares. |
| 8 | Low | The link "Back to the trains" is only 24 px high on a phone. Our own target is 44 px. | UI-03 | Add space around the link. |

**Update, later on 2026-12-15:** findings 2, 3, 4, 6, 7 and 8 and the one below are fixed on the branch `fix/qa-p0-p4-findings` (`docs/learn/18-quality-fixes/explanation.md`). Finding 1 goes into the plan of P5. Finding 5 stays as it is (Sakib).

**Found by reading the code, not tested:** if the internet is gone at the moment when the countdown ends, the booking page stays at 0:00 without a text. Fix together with number 2.

**Packages:** `npm audit` shows 18 moderate warnings in the backend and 18 in the website, all in the test tool Jest. None is high or critical.

## 4. All checks

### Accounts and roles (P2)

| ID | What I did | Expected | Actual | Result |
|---|---|---|---|---|
| AUTH-01 | Register with a Bangla name | `[201,false]` | `[201,false]` | Pass |
| AUTH-02 | Register again with the same phone / email / NID | `[409,409,409]` | `[409,409,409]` | Pass |
| AUTH-03 | Register with bad values: phone 01211111111, NID with 11 digits, password with 7, no name, email without @, name with a link, role ADMIN added | `[400,400,400,400,400,400,400]` | `[400,400,400,400,400,400,400]` | Pass |
| AUTH-04 | Log in; the refresh cookie is HttpOnly and SameSite | `[200,true,true]` | `[200,true,true]` | Pass |
| AUTH-05 | Wrong password and unknown phone give the same answer | `[401,true]` | `[401,true]` | Pass |
| AUTH-06 | Wrong email code, then the right one | `[400,200,true]` | `[400,200,true]` | Pass |
| AUTH-07 | Token without signature (alg none), with another secret, broken, and one changed letter | `[401,401,401,401]` | `[401,401,401,401]` | Pass |
| AUTH-08 | Access token after 14:59 and after 15:01 minutes | `[200,401]` | `[200,401]` | Pass |
| AUTH-09 | Use a refresh cookie, then use the old one again 5 minutes later (stolen cookie) | `[200,401,401]` | `[200,401,401]` | Pass |
| AUTH-10 | Log out: the access token and the cookie stop at once | `[204,401,401]` | `[204,401,401]` | Pass |
| AUTH-11 | Sixth login in one minute from one address | `[429,true]` | `[429,true]` | Pass |
| AUTH-12 | Admin search as guest / user / admin | `[401,403,200]` | `[401,403,200]` | Pass |
| AUTH-13 | Admin: unknown role, unknown user, and his own role | `[400,404,"refused"]` | `[400,404,"refused"]` | Pass |

### Search, fares and train information (P1, P3)

| ID | What I did | Expected | Actual | Result |
|---|---|---|---|---|
| SRCH-01 | Search as guest | `401` | `401` | Pass |
| SRCH-02 | Bad search: 30 Feb, same station, small letters, unknown station, no date, the same field twice, SQL text | `[400,400,400,400,400,400,400]` | `[400,400,400,400,400,400,400]` | Pass |
| SRCH-03 | Yesterday / today / last sale day / one day later | `["400","200","200","400"]` | `["400","200","200","400"]` | Pass |
| SRCH-04 | Train 701, Shovan, Chattogram to Dhaka costs 371 taka (R9.3) | `37100` | `37100` | Pass |
| SRCH-05 | Train 802 drives Dhaka to Chattogram, so it is not in the other direction | `[false,true]` | `[false,true]` | Pass |
| SRCH-06 | Night train 741 (23:30): at Feni it is already the next day | `[true,true,true]` | `[true,true,true]` | Pass |
| SRCH-07 | Berths only on the night train (R6.2) | `[false,true]` | `[false,true]` | Pass |
| SRCH-08 | Part of the way (Feni to Laksam): 0 seats in 6 days, seats tomorrow (R7.5, R7.7) | `[true,true]` | `[true,true]` | Pass |
| SRCH-09 | Train information without login: 701, unknown 9999, and text | `[200,404,400]` | `[200,404,400]` | Pass |
| SRCH-10 | 61st search in one minute | `[200,429]` | `[200,429]` | Pass |

### Booking (P4)

| ID | What I did | Expected | Actual | Result |
|---|---|---|---|---|
| BOOK-01 | Hold as guest, and as a user without a checked email | `[401,403]` | `[401,403]` | Pass |
| BOOK-02 | Another user reads, pays, and releases my booking | `[404,404,404,"HELD"]` | `[404,404,404,"HELD"]` | Pass |
| BOOK-03 | Bad holds: no seats, 5 seats, the same seat twice, seat 0, seat 57 of 56, coach of another train, coach of another class, trip 2147483648, own price added | `[400,400,400,400,400,400,400,400,400]` | `[400,400,400,400,400,400,400,400,400]` | Pass |
| BOOK-04 | Payment at 7:59.999 and at exactly 8:00.000 | `[200,"409 HOLD_OVER"]` | `[200,"409 HOLD_OVER"]` | Pass |
| BOOK-05 | Another user takes the seat at 7:59.999 and at exactly 8:00.000 | `["409 SEAT_TAKEN",201]` | `["409 SEAT_TAKEN",201]` | Pass |
| BOOK-06 | Payment started after 5 minutes: seat held until exactly 15:00, and a second click gives no more time | `["2026-12-14T06:15:00.000Z","2026-12-14T06:15:00.000Z","409 SEAT_TAKEN",201]` | `["2026-12-14T06:15:00.000Z","2026-12-14T06:15:00.000Z","409 SEAT_TAKEN",201]` | Pass |
| BOOK-07 | 4 tickets a day: 2 + 2 is fine, one more is refused, after a release 2 more are fine | `[201,201,"409 DAILY_LIMIT",200,201]` | `[201,201,"409 DAILY_LIMIT",200,201]` | Pass |
| BOOK-08 | New ticket day starts at midnight in Dhaka (18:00 UTC) | `[201,"409 DAILY_LIMIT",201]` | `[201,"409 DAILY_LIMIT",201]` | Pass |
| BOOK-09 | A hold on a second train while the first is active, and after its end | `["409 HOLD_ON_OTHER_TRAIN",201]` | `["409 HOLD_ON_OTHER_TRAIN",201]` | Pass |
| BOOK-10 | Sale ends 30 minutes before departure (15:00): at 14:29:59.999 and at 14:30 | `[201,409]` | `[201,409]` | Pass |
| BOOK-11 | Feni to Dhaka is allowed always; Chattogram to Feni only from 48 hours before departure | `[409,201]` | `[409,201]` | Pass |
| BOOK-12 | Sale of 25 December opens at 00:00 on 15 December | `[409,201]` | `[409,201]` | Pass |
| BOOK-13 | 12 users click the same seat at the same moment | `[1,11,1]` | `[1,11,1]` | Pass |
| BOOK-14 | One user sends 3 + 2 seats at the same moment, on one train and on two trains | `[[1,true],[1,true]]` | `[[1,true],[1,true]]` | Pass |
| BOOK-15 | One seat, two people: Chattogram to Feni, and Feni to Dhaka. A third one from Chattogram to Dhaka is refused | `[201,201,"409 SEAT_TAKEN"]` | `[201,201,"409 SEAT_TAKEN"]` | Pass |
| BOOK-16 | Search, seat map and booking show the same fare (R9.5) | `true` | `true` | Pass |
| BOOK-17 | Release twice, and pay after the release | `[200,"409 HOLD_OVER","409 HOLD_OVER"]` | `[200,"409 HOLD_OVER","409 HOLD_OVER"]` | Pass |
| BOOK-18 | The seat map for others has no name, phone or user | `[false,"IN_PROGRESS","MINE"]` | `[false,"IN_PROGRESS","MINE"]` | Pass |
| BOOK-19 | 11th hold in one minute | `429` | `429` | Pass |
| BOOK-20 | Unknown trip; seat map with a class that is not on the train; booking id "abc" | `[404,400,400]` | `[404,400,400]` | Pass |
| BOOK-21 | Hoarding: the same user takes the same seat again and again for one hour (hold 8 min, payment 10 min) | `stopped` | `possible, 71 minutes in a row` | **Fail** (Medium, finding 1) |

### Live updates (P4)

| ID | What I did | Expected | Actual | Result |
|---|---|---|---|---|
| LIVE-01 | A hold reaches the other page; time until the message | `["ok",true]` | `["ok",true]` | Pass |
| LIVE-02 | A live line with an expired token | `NOT_LOGGED_IN` | `NOT_LOGGED_IN` | Pass |
| LIVE-03 | One user opens 40 live lines, one after the other | `limited` | `all 40 accepted` | **Fail** (Low, finding 6) |

### General protection

| ID | What I did | Expected | Actual | Result |
|---|---|---|---|---|
| GEN-01 | Broken JSON, a body of 200 KB, unknown address | `[400,413,404]` | `[400,413,404]` | Pass |
| GEN-02 | An unknown API address answers in JSON, like all other errors | `true` | `false` | **Fail** (Low, finding 7) |
| GEN-03 | Protection headers, and no "X-Powered-By" | `[true,true,false]` | `[true,true,false]` | Pass |
| GEN-04 | Another website may not read the API (no CORS header) | `null` | `null` | Pass |
| GEN-05 | Private answers are not kept by the browser (Cache-Control: no-store on /bookings) | `true` | `false` | **Fail** (Low, finding 7) |
| GEN-06 | Refresh 200 times in one minute with a wrong cookie | `limited` | `no limit` | **Fail** (Low, finding 6) |

### Website in a real browser

| ID | What I did | Expected | Actual | Result |
|---|---|---|---|---|
| UI-01 | Choose a seat only with the keyboard (focus, Space) | `true` | `true` | Pass |
| UI-02 | The focus ring is visible on a seat | `true` | `true` | Pass |
| UI-03 | Seats and buttons on a phone are at least 44 px high | `[]` | `["Back to the trains 24"]` | **Fail** (Low, finding 8) |
| UI-04 | Reload keeps the class and the journey | `true` | `true` | Pass |
| UI-05 | Reload keeps the chosen seats | `1 seat selected` | `0 seats selected` | **Fail** (Low, finding 5) |
| UI-06 | Double click on "Continue" makes one booking | `1` | `1` | Pass |
| UI-07 | No page is wider than a phone with 320 px | `[]` | `[]` | Pass |
| UI-08 | Every page has its own title in the browser tab | `true` | `["eTrainTicket (learning project)"]` | **Fail** (Medium, finding 3) |
| UI-09 | Every field and button has a name, and every page one h1 and a language | `[]` | `[]` | Pass |
| UI-10 | Text contrast on the seat page is at least 4.5 to 1 | `[]` | `[]` | Pass |
| UI-11 | A booking number that does not exist: clear text | `There is no such booking.` | `There is no such booking.` | Pass |
| UI-12 | A broken booking number ("abc"): clear text and a way on | `true` | `"Some fields are not correct.", links: 0` | **Fail** (Low, finding 4) |
| UI-13 | A seat link without a class: clear text | `true` | `Some fields are not correct.` | **Fail** (Low, finding 4) |
| UI-14 | Station names in Bangla in the search form | `true` | `true` | Pass |
| UI-15 | Log out in another tab: the seat page goes to the login, and after the login back to the same seats | `[true, true]` | `[true, true]` | Pass |
| UI-16 | After a click on a link, the keyboard focus moves to the new page | `true` | `false` | **Fail** (Medium, finding 3) |
| UI-17 | My bookings changes by itself when a hold is released in another tab | `Released` | `still "Held for you"` | **Fail** (Medium, finding 2) |
| UI-18 | No errors in the browser console (answers 400, 401 and 404 of these tests do not count) | `[]` | `[]` | Pass |

## 5. Requirements P0 to P4

| Phase | Requirements | Done | Ready: waits only for Sakib | Open because a later phase has a part |
|---|---|---|---|---|
| P0 and all-through (tests, layers, README) | 18 | 1 | 0 | 17: they grow with every phase and end in P9 |
| P1 | 16 | 14 | 1: R2.2 | R6.2 (P8) |
| P2 | 12 | 11 | 0 | R15.2 (P5, P9) |
| P3 | 22 | 14 | 4: R2.7, R14.2, R14.3, R18.3 | R2.6 (P9), R9.3 (P8), R9.5 (P5), R9.6 (P8) |
| P4 | 25 | 0 | 21: R3.1 to R3.5, R5.1, R5.3, R5.4, R7.1, R7.2, R7.5 to R7.8, R8.1 to R8.3, R13.1 to R13.3, R26.1 | R4.1 to R4.3 (P8), R5.2 (P5) |

- Nothing that belongs to P0 to P4 alone is missing.
- **Built, but not marked before:** R10.6 (unpaid holds end by themselves) and R28.4 (unit tests for status, prices and the end of a hold; the refund follows in P7). Both were "Not Started" and are now "In Progress".
- R1.8 to R1.12, R2.3 and R8.4 to R8.6 have small numbers, but belong to P8.

## 6. Ideas for a better design

| Idea | Benefit | Cost | When |
|---|---|---|---|
| Payment: save every message of the payment service with a unique number, and work on it only once | No double payment, and every step can be checked later | Medium | P5, needed |
| A break after unpaid holds (finding 1) | Nobody can block a train without paying | Small | P5, together with failed payments |
| Request number in every log line, and logs as JSON | One problem can be followed from click to database | Small | P5 |
| A security log: role changes, refunds, cancellations (who, when) | Needed as soon as staff can change money or tickets | Small | P7, P8 |
| `trust proxy`, the address for live connections, and a health check that also asks the database | Without the first two, limits and live colours are wrong online | Small | P9, needed |
| Load pages only when they are opened | The website is one file of 596 KB (178 KB compressed). Phones start faster | Small | P9 |
| Waiting room when very many people come at once, as big ticket sites have | The server stays alive at 00:00, when the sale opens | Large | Only after the load test in P9 shows the need |
| Redis adapter for Socket.IO | Live updates with more than one server | Medium | Not now: one server is enough |
