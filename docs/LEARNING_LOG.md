# Learning Log

**How this file is used:** each finished task lists the concepts it taught. A concept listed here gets only a short explanation in later tasks. Say "explain this in detail" any time for the full version.

## Task 1 (2026-12-12): backend `/api/health`

Full explanation: [docs/learn/01-backend-health-route/explanation.md](learn/01-backend-health-route/explanation.md)

- **Node and npm:** `package.json`, scripts, `package-lock.json`, dependency vs devDependency, version ranges (`^`)
- **CommonJS:** `require` and `module.exports`
- **Express:** app, `Router`, `app.use` with a prefix, `req` and `res`, `app.listen`
- **HTTP:** GET vs POST, status codes 200 and 404, JSON, `Content-Type`
- **Layers:** route -> controller, and when a service is not needed
- **`app.js` vs `server.js`:** build the app in one file, start it in another
- **Express 5 detail:** the `listen` callback also receives startup errors
- **Configuration:** `process.env.PORT`, `.env.example`, `.gitignore`
- **Testing:** Jest, Supertest, `describe`/`it`/`expect`, Arrange-Act-Assert, failing test first, coverage and its limits
- **Git:** staging, commit, feature branch from `dev`

## Task 2 (2026-12-13): ESLint + Prettier for the backend

Full explanation: [docs/learn/02-eslint-prettier/explanation.md](learn/02-eslint-prettier/explanation.md)

- **Linter vs formatter:** ESLint finds likely mistakes, Prettier fixes the layout
- **ESLint flat config:** a list of settings objects, `ignores`, `files`, recommended rules
- **Globals:** names that exist without `require`, different for Node code and Jest tests
- **Check vs fix commands:** `lint` and `format:check` only report; `lint:fix` and `format` change files
- **Exit codes:** 0 means success, anything else means failure (this is what CI reads)
- **Line endings:** LF vs CRLF, and why Git on Windows can cause a Prettier warning

## Task 3 (2026-12-13): frontend foundation

Full explanation: [docs/learn/03-frontend-foundation/explanation.md](learn/03-frontend-foundation/explanation.md)

- **React:** component, JSX, `useState`, `useEffect` with cleanup, custom hook, `StrictMode`
- **React Router:** route table, shared layout with `<Outlet />`, `*` for "not found"
- **Vite:** development server, build, proxy for `/api` (and what CORS is)
- **Tailwind CSS:** styling with class names
- **ES modules vs CommonJS:** `import` in the frontend, `require` in the backend
- **API client:** `fetch` does not fail on 404 or 500; `ApiError`; cancelling with `AbortController`
- **Frontend tests:** React Testing Library, jsdom, Babel, fake `fetch`, `getBy` vs `findBy`
- **Mutation check:** break the code on purpose to prove a test can fail
- **`.gitattributes`:** the same line endings on every computer

## Task 4 (2026-12-14): browser tests, CI, README (end of P0)

Full explanation: [docs/learn/04-ci-and-e2e/explanation.md](learn/04-ci-and-e2e/explanation.md)

- **End-to-end tests:** Playwright, a real browser with the real backend, `webServer`, trace
- **CI vs CD:** check every change vs publish it
- **GitHub Actions:** workflow, trigger, job, step, runner, artifact, `needs`, `permissions`
- **`npm ci` vs `npm install`:** exactly the lock file vs possibly newer versions
- **`npm audit`:** known security problems and severity levels
- **Branch protection:** GitHub enforces pull requests and green checks
- **Git flow:** one branch per main task, one pull request into `dev`

## Task 5 (2026-12-14): database with stations, trains and stops (P1 subtask 1)

Full explanation: [docs/learn/05-database-reference-data/explanation.md](learn/05-database-reference-data/explanation.md)

- **Tables:** primary key, foreign key, unique constraint, index, `null` vs `0`
- **Prisma 7:** schema, client, driver adapter, `prisma.config.js`
- **Migrations:** `migrate dev` (development) vs `migrate deploy` (CI and live), shadow database
- **Seed:** upsert, idempotent, natural key
- **Transaction:** all or nothing
- **Zod:** check the data before writing it
- **Repository layer:** Prisma calls in one place
- **Pure functions:** rules without a database are easy to test
- **Integration tests:** a real, separate test database; Jest projects and `globalSetup`
- **CI service container:** a temporary PostgreSQL for one job
- **`overrides`:** force a fixed version of a package that another package brings

## Task 6 (2026-12-14): seat layouts (P1 subtask 2)

Full explanation: [docs/learn/06-seat-layouts/explanation.md](learn/06-seat-layouts/explanation.md)

- **Data-driven code:** differences live in data (pictures), not in `if` statements
- **Factory pattern:** one function builds every coach grid
- **`Object.freeze`:** protect shared settings from changes
- **`Object.hasOwn`:** a safe check for a key that comes from outside
- **Table tests:** `describe.each` and `it.each`
- **Independent expected values:** tests must not copy the code's own data

## Task 7 (2026-12-14): trips and coaches (P1 subtask 3)

Full explanation: [docs/learn/07-trips-and-coaches/explanation.md](learn/07-trips-and-coaches/explanation.md)

- **Template vs instance:** a train is the timetable, a trip is one real journey
- **Time zones:** store moments in UTC, decide calendar days in Asia/Dhaka
- **Database enum:** a fixed list of allowed values
- **Batch insert:** many rows in one command
- **Race condition:** let a unique constraint decide, do not ask first
- **Deadlock:** avoid it by always using the same order
- **`??` vs `||`:** `??` keeps `false` and `0`
- **Passing `now` in:** tests can choose the date

## Task 8 (2026-12-14): accounts and login (P2 subtask 1)

Full explanation: [docs/learn/08-accounts-and-login/explanation.md](learn/08-accounts-and-login/explanation.md)

- **Authentication vs authorization:** who are you, and what may you do (401 vs 403)
- **Password hash:** bcrypt, salt, cost, the 72-byte limit
- **JWT:** everyone can read it, only the secret can sign it
- **Access and refresh token:** short and not stored vs long and cancellable
- **Cookie protection:** `HttpOnly`, `Secure`, `SameSite`, `Path`
- **Token rotation:** each refresh token works once; reuse ends all logins
- **Middleware:** checks before the controller; one error handler at the end
- **Query injection:** never pass an unchecked object into a database query
- **Dependency injection:** pass the database, secret and clock in
- **Fail fast:** check the settings at the start

## Task 9 (2026-12-14): email codes and rate limits (P2 subtask 2)

Full explanation: [docs/learn/09-verification-and-rate-limits/explanation.md](learn/09-verification-and-rate-limits/explanation.md)

- **One-time code (OTP):** proves that an email address belongs to the user
- **HMAC:** a hash with a secret key, for values that are easy to guess
- **Count first, then compare:** the database gives out only 5 tries
- **Sliding window:** at most N requests in *any* 60 seconds
- **Redis and Lua:** a fast memory store; a script runs as one step
- **429 and `Retry-After`:** "too many requests", and how long to wait
- **Fail open:** if the helper is down, let people in and write a warning
- **Adapter:** one `send` function for the real and the fake mailer
- **Contract test:** the same tests for two versions of one thing

## Task 10 (2026-12-14): roles, profile and password (P2 subtask 3)

Full explanation: [docs/learn/10-roles-and-profile/explanation.md](learn/10-roles-and-profile/explanation.md)

- **Re-authentication:** ask for the password again before a sensitive change
- **Pending change:** keep the new value until the code proves it
- **Protect the whole router:** new admin routes are safe by default
- **No id in the URL:** the user id comes from the token, so nobody can ask for someone else's data
- **400 vs 401:** a wrong current password is not "please log in"
- **Side effects after the commit:** a failed notice must not undo or hide a saved change
- **Reuse by a callback:** one code service, and each caller says what happens after the right code

## Task 11 (2026-12-14): security fixes (P2 subtask 4, part 1)

Full explanation: [docs/learn/11-security-fixes/explanation.md](learn/11-security-fixes/explanation.md)

- **Token version:** one number ends all old tokens at once
- **Attack tests:** repeat the attack first (red), then fix it (green)
- **Limit per account, not only per IP:** an attacker can have many addresses
- **Count first, then check:** guesses that arrive together cannot pass
- **Fallback store:** breaking Redis does not switch off the limits
- **Timing attack:** the same slow check for known and unknown phones
- **ReDoS:** one complicated text pattern can block the server; use simple ones
- **Never send text from strangers:** no user-written name in code emails

## Task 12 (2026-12-15): database rules and login pages (P2 subtask 4, part 2)

Full explanation: [docs/learn/12-login-pages/explanation.md](learn/12-login-pages/explanation.md)

- **CHECK constraint:** the database refuses a wrong value, even when our code has a bug
- **Partial unique index:** "only one admin", but many users with other roles
- **React context:** the whole app knows who is logged in
- **Three states:** loading, guest, logged in
- **Guard routes:** comfortable for the user, but the real check is in the backend
- **Single flight:** requests that fail together share one refresh
- **Grace period:** an old refresh token works 10 more seconds, for two tabs
- **Fake mailbox:** the browser test reads the email code without a real email

## Task 13 (2026-12-15): logout in all tabs and account pages (P2 subtask 4, part 3)

Full explanation: [docs/learn/13-account-pages/explanation.md](learn/13-account-pages/explanation.md)

- **Session id:** one random number connects all tokens of one login, so a logout ends them all
- **`BroadcastChannel`:** tabs of one website send each other messages, free and built in
- **Comfort or protection:** the message is comfort, the check on the server is the protection
- **Race between logout and refresh:** change the row first, then delete, so nothing appears afterwards
- **`undefined` in a Prisma filter:** it means "no condition", so check the value first
- **Two-step change:** the old value counts until the code is right
- **`key` in React:** a new key gives a fresh component

## Task 14 (2026-12-15): search, fares and train info, backend (P3 subtask 1)

Full explanation: [docs/learn/14-search-and-fares/explanation.md](learn/14-search-and-fares/explanation.md)

- **Money without decimals:** 180 × 1.35 is 243.00000000000003 for a computer, so rounding up gives 244. Use whole paisa
- **Pure function:** the same input always gives the same output. No database, no clock, so it is easy to test
- **Limits to the millisecond:** test 1 ms before and exactly at the limit
- **N+1 queries:** one query per train is slow. One query for all trains was about 10 times faster
- **Cache with an end time (TTL):** save what rarely changes, and calculate what depends on the time
- **Cache as a helper, not a need:** every Redis problem means "ask the database"

## Task 15 (2026-12-15): search and train pages (P3 subtask 2)

Full explanation: [docs/learn/15-search-pages/explanation.md](learn/15-search-pages/explanation.md)

- **Search in the URL:** reload, back button and shared links work. But check every part, because people can change it
- **Race condition in the browser:** a slow old answer must never replace a newer one
- **Derived values:** calculate them from the state, do not save them a second time
- **`datalist`:** suggestions without a package
- **`localStorage`:** only for data without secrets, and the text in it may be broken
- **File names on Windows:** `A.jsx` and `a.js` are the same name there, but not on Linux
- **Planted bugs test the tests:** one bug was missed at first, so the test was too weak
- **Day or exact time:** decide it once for every rule. Two right parts can still not fit together
- **Simulated browser (jsdom):** it draws nothing. Only a real browser finds a seat in the wrong place
- **`replace: true`:** changes the URL without a new step for the back button

## Task 16 (2026-12-15): booking engine, backend (P4 part 1)

Full explanation: [docs/learn/16-booking-engine/explanation.md](learn/16-booking-engine/explanation.md)

- **"First check, then save" is unsafe:** two requests check at the same moment, and both see a free seat
- **Transaction:** all steps or none
- **`SELECT ... FOR UPDATE`:** locks a row, and the next request waits
- **Deadlock:** two requests wait for each other. Always lock in the same order
- **The database has the last word:** a primary key and CHECKs refuse also when our code has a bug
- **Atomic counter:** check and add in one SQL command
- **Segment:** one seat can be sold again on another part of the route
- **Redis lock:** fast, but only a help. Without Redis, the database still protects
- **State machine:** a table of the allowed changes. Everything else is an error
- **node-cron:** starts work at fixed times, for example every minute

## Task 17 (2026-12-15): seat page, booking page, live updates (P4 part 2)

Full explanation: [docs/learn/17-booking-pages/explanation.md](learn/17-booking-pages/explanation.md)

- **WebSocket:** a line that stays open, so the server can send first. Socket.IO connects again by itself
- **Room:** a message goes only to the pages that show this train
- **Events after the transaction:** never tell about something that the database may take back
- **Lazy expiry:** the time decides in every query. Timers and jobs are only help
- **Countdown:** compare with the clock, never count the ticks. The remaining time comes from the server
- **Send "something changed", not the change:** the page asks again, so there is only one truth
- **After a new connection, load again:** messages may be lost in between
- **`<dialog>` with `showModal()`:** a pop-up that also works with the keyboard
- **Container:** one place that builds all services, so all parts share the same ones

## Task 18 (2026-12-15): fixes from the test report

Full explanation: [docs/learn/18-quality-fixes/explanation.md](learn/18-quality-fixes/explanation.md)

- **Focus after a page change:** in React, only a part of the page changes. The code must tell a screen reader, by moving the focus to the new heading
- **`Cache-Control: no-store`:** the browser must not keep this answer, for example on a shared PC
- **404 for the API:** the last route answers in JSON, because programs cannot read an HTML page
- **Check and act without a pause:** nothing may run between "are there 10?" and "add one"
- **After a refusal, wait longer:** trying again every 2 seconds makes the problem bigger
- **Planted bugs also test the tests:** one check was true for the whole page, so it could never fail

## Task 19 (2026-12-15): payment with our own test page (P5 part 1)

Full explanation: [docs/learn/19-payment/explanation.md](learn/19-payment/explanation.md)

- **Idempotency key:** the same key = the same try, so a double click never pays twice
- **Adapter:** our code knows only the form of a payment service. A test page and a real company fit into the same place
- **A message is only a reason to ask:** the server asks the payment service itself, and compares number, amount and currency
- **One way for three callers:** message, browser and job call the same function, so a lost message changes nothing
- **Compensation:** money cannot be rolled back, so a refund does the opposite. It needs a second transaction
- **Never wait for another company inside a transaction:** locks and connections would wait too
- **Partial unique index:** only one PAID payment per booking, guarded by the database

## Task 20 (2026-12-15): SSLCommerz and shurjoPay (P5 part 2)

Full explanation: [docs/learn/20-payment-companies/explanation.md](learn/20-payment-companies/explanation.md). Setup: [docs/setup/payment-sandboxes.md](setup/payment-sandboxes.md)

- **Sandbox:** a practice copy of a company. Try it, because it can be different from its documentation
- **Token login:** name and password once, then a token for some minutes (shurjoPay)
- **Check answers from outside:** with Zod, like input from a user. An unknown code means "not ready", never a guess
- **Save who did it:** each payment knows its company, so the right one is asked later
- **Change only when it is safe:** the first company is asked before a second page opens
- **Fake server in tests:** a small real HTTP server finds wrong addresses and field names. A mock of `fetch` does not
- **IPN:** a message from server to server. It cannot reach `localhost`
- **Send little personal data:** only what is required, never the NID, never into logs
- **Never trust the browser:** the server takes the price from its own database, so a changed price in the browser has no effect ([security review](qa/P5-payment-security-review.md))
- **Rules in code, secrets in `.env`:** rules are the same everywhere and checked by tests
- **Circuit breaker:** after 2 tries without an answer, stop asking for 2 minutes. The other company still works
- **"No answer" and "no" are different:** only the first one means that a company is down
- **Keep-alive:** a small signal every minute, because a quiet connection gets closed

## Task 21 (2026-12-15): the ticket (P6 part 1)

Full explanation: [docs/learn/21-tickets/explanation.md](learn/21-tickets/explanation.md)

- **PNR:** a random number that nobody can guess. The paper proves nothing, only the answer of the server
- **`crypto.randomBytes`:** random numbers for secrets. `Math.random()` can be predicted
- **QR code:** a picture of a link. The phone camera opens it, so we need no scanner
- **Masking:** show only the last 4 digits of private numbers
- **Outbox:** save the email together with the booking, send it later. Nothing is forgotten
- **`FOR UPDATE SKIP LOCKED`:** several workers share one list, and nobody takes the same row
- **Save the next try before you start:** then a crash in the middle loses nothing
- **Keyset pagination:** "after this row", so no row is lost or shown twice
- **CHECK constraint:** the database refuses a paid booking without a PNR

## Task 22 (2026-12-16): the database stores UTC

Full explanation: [docs/learn/22-database-time/explanation.md](learn/22-database-time/explanation.md)

- **UTC:** world time without a zone. Store UTC, show Bangladesh time
- **`timestamptz`:** stores a moment. Without a zone in the text, PostgreSQL uses the zone of its settings
- **Two mistakes can hide each other:** wrong when saving and wrong when reading looks right
- **Data migration:** a migration can also correct rows, not only change tables. Backup first

## Task 23 (2026-12-16): feedback and train rating (P6 part 2)

Full explanation: [docs/learn/23-feedback/explanation.md](learn/23-feedback/explanation.md)

- **Lost update:** two people read the same old sum, and one change disappears. Let the database add in one statement
- **`INSERT ... ON CONFLICT DO UPDATE`:** create the row, or add to it, in one step
- **Saved totals:** sum and count are fast to read. The single ratings stay the source
- **Check again when it is time:** a job that waits for days must look at the data of now
- **New enum value:** PostgreSQL cannot use it in the same transaction, so it needs two migrations
- **Not everything belongs into the cache:** a value that must be new at once, and is cheap to read, stays outside
- **Radio buttons under pictures:** keyboard and screen reader work without own code

## Task 24 (2026-12-16): emails in the app

Full explanation: [docs/learn/24-email-page/explanation.md](learn/24-email-page/explanation.md)

- **A proof must stay outside:** a code that proves "this mailbox is mine" must never be on the website
- **One way out:** when every email goes through one function, nobody can forget to save it
- **After the point of no return, only log errors:** the email is out, so an error must not start a second try
- **IDOR:** asking for the data of somebody else with their id. Without a user id in the address, it is not possible
- **`<details>`:** the browser opens and closes a text, without JavaScript

## Task 25 (2026-12-16): tests that give the same result every time

Full explanation: [docs/learn/25-stable-tests/explanation.md](learn/25-stable-tests/explanation.md)

- **Flaky test:** the same code is sometimes green and sometimes red. Find the cause, do not only run it again
- **Time limit of a test:** it is there for a test that hangs, not to measure the speed of the PC
- **Test isolation:** each test must clean up, also an open request, or it breaks the next test
- **Random order (`jest --randomize`):** finds tests that depend on each other
- **Fixed date in a test:** also give the test a fixed clock, or it fails when the day is over

## Task 26 (2026-12-16): cancel a ticket and get the money back (P7 part 1)

Full explanation: [docs/learn/26-cancellation/explanation.md](learn/26-cancellation/explanation.md)

- **Rules as data:** the refund limits are a table. A loop finds the row, so a new price list changes no logic
- **Edge of a limit:** test exactly 48 hours, and 1 millisecond less. Most mistakes are there
- **Check again after the lock:** between "look" and "do", the time or another click can change everything
- **The amount from the page is only compared, never paid:** the server calculates it itself
- **Idempotent payout:** the same refund number twice is one payment. So "try again" is safe
- **Order with an outside service:** first the company, then our database. Decide which mistake is less bad
- **Simulation behind an adapter:** a real refund API later changes one file

## Task 27 (2026-12-16): the railway cancels a train (P7 part 2)

Full explanation: [docs/learn/27-trip-cancellation/explanation.md](learn/27-trip-cancellation/explanation.md)

- **Mark first, then work:** one small change stops the sale at once. The long work comes after it
- **Job that finishes the work:** it looks for what is left, so a stopped server forgets nobody
- **`FOR SHARE` and `FOR UPDATE`:** many readers can hold the first lock together, but a writer must wait for all of them
- **Question inside the UPDATE (`WHERE cancelledAt IS NULL`):** of two clicks, only one changes something
- **Do not cache what must be true now:** the list of trains may be 1 minute old, "cancelled" may not

## Task 28 (2026-12-16): XTRA coaches (P8 part 1)

Full explanation: [docs/learn/28-xtra-coaches/explanation.md](learn/28-xtra-coaches/explanation.md)

- **Plan and real rows:** save the wish for a period, and create the real coaches when the trip exists
- **Check, then act:** between the count and the insert, another person can do the same. A lock before the count stops this
- **Lock the parent:** you cannot lock a row that does not exist yet. So lock the train, not the new coach
- **Soft delete:** `removedAt` in place of DELETE, because old bookings still need the row
- **Partial unique index:** a rule only for some rows, here only for coaches that are not removed
- **One router, two areas:** the same code for admin and organizer, and each area checks its own role

## Task 29 (2026-12-16): holiday trains (P8 part 2)

Full explanation: [docs/learn/29-holiday-trains/explanation.md](learn/29-holiday-trains/explanation.md)

- **Calculate with one number:** change "00:50 on the next day" into minutes (1490), add, and change it back. Then midnight is no special case
- **Copy, not link:** the holiday train has its own stops. A later change of the old train does not change it
- **"Highest number + 1" is a race:** two people read the same number. Lock first, then read
- **Table lock:** for the rare case in which there is no row to lock yet. Reading goes on
- **The question that locks (`SELECT ... FOR SHARE`):** after the wait, PostgreSQL checks the condition again
- **One rule, one place:** the page asks the server for the new times and does not calculate them again

## Task 30 (2026-12-16): ticket counter (P8 part 3)

Full explanation: [docs/learn/30-ticket-counter/explanation.md](learn/30-ticket-counter/explanation.md)

- **One limit for two ways to buy:** count for the person (NID), not for the account. Both ways write into the same row
- **Read, then write is a race:** two requests read "0", and both write. One question that checks and adds stops this
- **Share the guards:** the website and the counter call the same service, so no rule can be forgotten in one of them
- **One table with a "channel":** the CHECK in the database says which columns each kind must have
- **Transaction:** ticket, seats and cash are saved together, or nothing is saved
- **No personal numbers in an address:** use POST, because addresses are written into logs
- **A job cannot pay cash:** this refund waits for a person

## Task 31 (2026-12-16): standing tickets (P8 part 4)

Full explanation: [docs/learn/31-standing-tickets/explanation.md](learn/31-standing-tickets/explanation.md)

- **Count for each part of the route:** 5 people to Laksam and 5 others from Laksam fit into one coach. So the fullest part decides, not the sum
- **Two kinds of guards:** a seat has a name, so a unique key protects it. A number of people needs a counter with a CHECK
- **"One for each person":** a small table whose key is (trip, person). The second row is impossible
- **A lock can also be for fairness:** the counter alone stops the 6th person. The lock makes sure that the next person gets the emptiest coach
- **`generate_series`:** PostgreSQL makes the rows 0, 1, 2... itself, so one question changes all parts of the route
- **A new kind of ticket, the old way:** only the taking and the giving back are new. Payment, refund and emails stay the same

## Task 32 (2026-12-16): eye button for passwords

Full explanation: [docs/learn/32-password-eye/explanation.md](learn/32-password-eye/explanation.md)

- **`type="password"` is only a picture of dots:** the browser has the real text. The button changes the type between `password` and `text`
- **A button in a form sends the form,** if it does not say `type="button"`
- **An icon has no words:** `aria-label` gives the button a name for screen readers
- **One component for all forms:** the state "shown or hidden" lives in the field, not in each page

## Task 33 (2026-12-17): TTE pages and the change to a seat (P8 part 5)

Full explanation: [docs/learn/33-tte-and-upgrades/explanation.md](learn/33-tte-and-upgrades/explanation.md)

- **Calculate, do not save:** the timetable and the clock already say where a train is. A saved position must be moved by somebody, and can be wrong
- **Idempotent job:** it runs every minute, but the key (one row for each booking) lets each message go out only once, also with two servers
- **Day offset:** a stop at 00:30 on the next day is "30 minutes, day 1". Forget the day, and the night trains are wrong
- **Say what you have chosen:** the TTE sends the seat, and the server checks it again after the lock
- **Look again after the lock:** the second person waits, and then asks again which seat is free
- **Locks always in the same order:** otherwise two requests can wait for each other forever (deadlock)
- **Strategy pattern:** one difficult way (the money) and small steps that can be changed (ticket or 50 taka)
- **Partial unique index:** a unique rule for some rows only. Many old tries, but one that counts
- **Do not save what you can ask:** a saved "free seat" gets old. A question to the database is always true
- **Ask before a step that nobody can undo:** the first click asks, the second one does it

## Task 34 (2026-12-17): ready for the internet (P9 part 1)

Full explanation: [docs/learn/34-ready-for-the-internet/explanation.md](learn/34-ready-for-the-internet/explanation.md)

- **Proxy:** online, other servers stand between the user and our server. The connection shows their address, and the real one is only in a header
- **Anybody can write a header.** Believe it only when a secret proves who wrote it
- **Error objects can have personal data inside:** a database error repeats the values of the request
- **Check the settings at the start:** a wrong setting must stop the server, and not surprise a user later
- **Clean stop:** no new requests, finish the open ones, then close the database
- **Running and ready are two questions:** a restart helps the first one only
- **`cors` does not protect WebSockets:** the server must check `Origin` itself
- **Code splitting:** `lazy(() => import(...))` makes an own file for each page
- **Error boundary:** catches an error while React draws a page, so the screen is not empty
- **`NODE_ENV=development` makes a build bigger:** measure only a production build

## Task 35 (2026-12-17): load test and security test (P9 part 2)

Full explanation: [docs/learn/35-load-and-security-tests/explanation.md](learn/35-load-and-security-tests/explanation.md)

- **Virtual user (VU):** one of many invented people that k6 plays at the same time
- **p95:** 95 of 100 requests are faster than this number. An average hides the slow ones
- **Threshold:** a limit in the test. When it is broken, the test fails
- **Measure before you fix:** my first two ideas about the slow hold were wrong. The times of every single request showed the real reason
- **Connection pool:** opening a database connection is slow, so keep it open and use it again
- **Node has one thread:** one long loop stops the server for everybody
- **The page is no protection:** what a page hides, anybody can still ask the API
- **IDOR:** changing the number in the address to see the data of somebody else. Every query must also ask "is it yours?"
- **OWASP Top 10:** the list of the most common security problems of websites
- **4xx and 5xx:** 4xx = the visitor made a mistake, 5xx = we did. Strange input must never give 5xx
- **Limit in one place:** the login check counts the requests of each user, so no page can forget it
- **Test isolation:** each test file cleans up first. Otherwise it can pass or fail only because of the order of the files

## Task 36 (2026-12-17): online database, Redis and backups (P9 part 3)

Full explanation: [docs/learn/36-online-database/explanation.md](learn/36-online-database/explanation.md)

- **Least privilege:** give every program only the rights that it needs. Then a mistake or an attack cannot do more than that
- **Role:** a user of PostgreSQL. `GRANT` gives rights, `REVOKE` takes them away, `DEFAULT PRIVILEGES` are for tables that come later
- **TLS/SSL:** encryption on the way. It needs two things: nobody can read it, and the other side is really who it says
- **Certificate and CA:** a CA signs the certificate of a server. Who has the certificate of the CA can check it
- **Connection pooler:** a program between the app and the database that shares few connections
- **`pg_dump` and `pg_restore`:** save a database into a file, and build it again from the file
- **A backup is only real after a restore:** otherwise it is a hope
- **Write first, rename at the end:** so a half file never looks like a complete one
- **Redis commands are counted:** one check of a sliding window costs 5 commands

## Task 37 (2026-12-17): the live website (P9 part 4)

Full explanation: [docs/learn/37-live-website/explanation.md](learn/37-live-website/explanation.md)

- **CD (continuous deployment):** good code on `main` goes online automatically, always with the same steps
- **Deploy hook:** a secret address. Who opens it starts an update
- **Reverse proxy:** a server that takes the request and passes it on. Vercel does this for `/api`
- **CSP (Content Security Policy):** a list for the browser: what it may load and where it may send data
- **GitHub environment:** a place for secrets that only chosen branches can use
- **Pin an action:** use the number of the commit, because a name like `v7` can move to other code
- **Migrations may only add:** for some minutes, the old and the new server use the same tables
- **Check the version, not only the answer:** otherwise the old version says "all good"

## Task 38 (2026-12-17): final review and code map (P9 part 5)

Full explanation: [docs/learn/38-final-review/explanation.md](learn/38-final-review/explanation.md)

- **Knowledge graph:** dots (files, functions) and lines (imports, calls) between them
- **Static analysis:** a tool reads the code and does not run it
- **Extracted and inferred:** a line is really written in the code, or the tool has concluded it
- **Virtual environment (Python):** an own folder for the packages of one tool, like `node_modules`
- **Hub:** a dot with very many lines. A change there touches many places
- **Documents get old:** compare them with the code before you finish
- **Known limitation:** say honestly what does not work, and why

## Task 39 (2026-12-17): a simpler website

Full explanation: [docs/learn/39-simple-ui/explanation.md](learn/39-simple-ui/explanation.md)

- **Disclosure:** a button that shows and hides a part of the page. `aria-expanded` says if it is open
- **Mobile-first:** classes without a prefix are for the phone, `lg:` is only for wide windows
- **Design token:** a name for what a colour is for, such as `brand`
- **Shared component:** one place for one look, so a change is made only once
- **Event listener clean-up:** what an effect adds, it must also remove
- **Jest knows no CSS:** only a real browser can say if people see something
- **Visual hierarchy:** what people look for (time, price) is big, the rest is normal or grey
- **`position: sticky`:** scrolls, but stops at the edge of the window. It never leaves its parent
- **`display: contents`:** the box disappears, and only its children stay
- **Contrast:** how different the text and its background are. Normal text needs at least 4.5 to 1
- **Time bomb:** a test with a fixed date and the real clock. It is green today and red on a later day
- **`overrides`:** tells npm which version to use, also inside of other packages
