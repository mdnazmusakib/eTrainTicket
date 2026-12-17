# P9: load test and security test

Date: 2026-12-17. Branch: `feature/load-and-security-tests`. Requirements: R16.5, R2.6. Rules: BR-33.

**Result:** the load test passes, and no seat was sold twice. The security test found **no serious problem and 2 medium ones. Both are fixed and have tests.** There are 8 small points. Sakib chose to fix 2 of them now (2026-12-17), and both are fixed too.

## 1. Load test

**How:** `npm run test:load` in `backend/`. It starts the real app on port 3300 with the test database, all 122 trains and 61 invented users. The limits (R15) are on. k6 plays the users.

| Part | What happens | Target | Result | |
|---|---|---|---|---|
| Search | up to 30 people for 2 minutes, 1,597 searches | p95 below 800 ms | **17 ms** (slowest: 69 ms) | passed |
| Own seats | 30 people take 120 seats of one train | p95 below 1,000 ms | **806 ms** (half of them: below 80 ms) | passed |
| Same seat | 30 people want one seat at the same moment, 4 times | p95 below 1,000 ms, exactly 1 winner each time | **155 ms**, 4 winners for 4 seats | passed |
| Errors | all parts | below 1% | **0%** | passed |
| Seats sold twice | counted in the tickets of the database | 0 | **0** (124 tickets, as expected) | passed |

p95 means: 95 of 100 requests were faster than this.

### What was slow, and the fix

In the first runs, the hold **missed its target**: p95 was 1.38 to 1.63 seconds.

| What I thought | What I measured |
|---|---|
| The program is slow right after the start | Wrong. After 2 minutes of searches, it was still slow |
| The connections to the database are closed | **Right.** They closed after 10 quiet seconds. Opening 10 again takes up to 0.4 seconds, even without any work |

Now they stay open for 5 minutes (`backend/src/lib/prisma.js`). The first group is still the slowest, because some connections open only then. Later groups need about 0.05 to 0.2 seconds.

### What these numbers do not say

- They are from one PC with 4 GB of memory, where k6, the server and the database run together. They show problems in our code, but not how many people the online server can serve.
- Redis was replaced by memory. Online, each request also needs the way to Redis and to the database. This can only be measured in P9 part 4.

## 2. Security test

**How:** I read the code that is newer than the reports of P4 and P5, and attacked a running copy of the app with the test database. Nothing outside this PC was attacked. The table uses the [OWASP Top 10 of 2025](https://owasp.org/Top10/2025/).

| OWASP | What I tried | Result |
|---|---|---|
| A01 Access control | all 60 private addresses without a login | 401 everywhere |
| | all 30 staff addresses with each of the 4 wrong roles | 403 everywhere |
| | 10 actions on the ticket of somebody else, with 5 roles | 404, and nothing changed |
| | **passengers of a train that is not running, as TTE** | **MEDIUM, fixed (S1)** |
| A02 Settings | headers of the API, test page for payments online, wrong online settings | good; the website still needs headers (see 8 below) |
| A03 Packages | `npm audit` | 0 problems in the running app; 18 "moderate" in test tools |
| A04 Secrets | passwords and keys in Git, how passwords and tokens are saved | none in Git; only hashes in the database |
| A05 Injection | SQL in addresses, objects instead of texts, code in emails and reviews | blocked; React shows everything as text |
| A06 Design | **a period of 10,000 years for XTRA coaches and holiday trains** | **MEDIUM, fixed (S2)** |
| | 30 people and one seat | 1 winner |
| A07 Login | tokens without a signature, with another secret or algorithm, too old, or changed | 401 |
| A08 Changed data | own role, own price, own refund amount in the request | 400, or the server uses its own number |
| A09 Logs | personal data in logs (P9 part 1) | hidden; but see 7 below |
| A10 Errors | empty, wrong and very deep input to every address | no crash; but see 1 below |

### The 2 medium problems

| | Problem | Who could do it | Fix | Test |
|---|---|---|---|---|
| S1 | The page of the TTE shows only running trains (your rule). But the API also answered for every other train, also one in 6 days: name of the passenger, seat, and the last 4 digits of NID and phone | every TTE | The server checks it itself (`tte.service.js`, `findRunningTrip`). Answer: 409 | `upgrade.test.js` |
| S2 | The server made a list of all days before it checked "at most 30 days". With 10,000 years, the whole server stopped for **5 seconds, for everybody** | every organizer | It calculates the number of days without a list (`extraCoaches.js`, `countDates`) | `allRoutes.test.js` |

### Small points (Sakib, 2026-12-17: fix 1 and 4, keep the others)

| | Point | My idea |
|---|---|---|
| 1 | A broken address (`/api/tickets/%`), an unknown text format, or an invisible sign in the reason of a cancellation gets "500, our mistake" and not "400, your mistake". Nothing breaks, but the log fills | **Fixed.** The new tests found one more place: the payment address, which needs no login |
| 2 | 10 wrong passwords close the login of a phone number for 15 minutes. So a stranger can lock somebody out for a short time | Keep. Without it, guessing is easier |
| 3 | The registration says that a phone, email or NID "is already registered" | Keep. The user needs to know it, and only 30 tries an hour are possible |
| 4 | Some addresses for logged-in users have no limit, for example "change my name" | **Fixed:** 300 requests in a minute for each user, all pages together |
| 5 | After a logout, an open seat page still gets "a seat has changed" and the number of viewers. It never gets personal data | Keep |
| 6 | 18 "moderate" warnings in Jest, our test tool. It does not run online | Wait for the next version of Jest |
| 7 | Nothing saves who gave somebody a staff role, and when | Good for a real company. It needs a new table |
| 8 | Vercel must send security headers for the website, so that no other website can put our page into a frame | Needed, in P9 part 4 |

After these fixes, the load test passed again: search 15 ms, own seats 767 ms, same seat 157 ms (all p95), and no seat was sold twice.

### One-time codes (question of Sakib, 2026-12-17)

There are 4 kinds: for a new account, a new email, a new phone number, and for cancelling a ticket. All use the same code (`oneTimeCode.service.js`).

| Question | Answer |
|---|---|
| How long is it? | 6 digits, so 1,000,000 possibilities |
| How long does it work? | 10 minutes, and only once |
| Wrong tries | 5 for each code. After that, the right code is refused too, and the user needs a new one. The account is not locked |
| New codes | 3 in 10 minutes for one user, all kinds together. Also 5 in an hour to one email address, from all accounts together |
| After a restart | Wrong tries are in PostgreSQL, so they always stay. The number of new codes is in Redis and stays too. Only while Redis is down, the memory of the server counts, and a restart forgets it |
| Can somebody guess it? | At most 15 tries in 10 minutes, and only with the login of this user. That is about 0.2% in a whole day |

No weak point that needs a fix now. Before **real** SMS are sent, one phone number also needs a limit (idea: 5 in an hour, like an email address). Otherwise, somebody with many accounts could send many SMS to a stranger.

## 3. Planted bugs

| Bug | Found by |
|---|---|
| Everybody can release every booking | `allRoutes.test.js` |
| The counter forgets to check the role | `allRoutes.test.js` |
| Tokens are believed without checking the signature | `allRoutes.test.js` |
| The search of the TTE works for every train | `upgrade.test.js` |
| No protection against selling a seat twice | load test: 120 winners and not 4 |
| Every hold is 1.5 seconds slower | load test: p95 2.27 seconds |

| The limit for one user counts all users together | `allRoutes.test.js` |
| A broken address gets 500 again | `allRoutes.test.js` |
| The rule for the invisible sign is gone | `allRoutes.test.js` |
| A code can be tried without end | `verification.test.js` |

**10 of 10 found.**

This test was made by the same assistant that wrote the code. Before real money, an independent person must test it.
