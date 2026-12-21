# Architecture

> **Status:** APPROVED by Sakib, 2026-12-11. Built and online since 2026-12-17. Compared with the code on 2026-12-17 (P9 part 5).
> **Builds on (approved):** `docs/BUSINESS_RULES.md` (source of truth, BR-xx), `docs/REQUIREMENTS_TRACE.md` (R1 to R30), `docs/IMPLEMENTATION_ROADMAP.md` (P0 to P9), `CLAUDE.md` (stack, layers, git rules).
> **Diagrams:** `docs/ARCHITECTURE_DIAGRAMS.md` (system, layers, hold and payment sequences, data model, booking states, CI/CD).
> This file does **not** change any business rule. Where it needs a business answer, it says so in section 18.
> Architecture decisions are numbered `AD-xx` (list in section 17). Every later task can point to them.

---

## 0. How to read this file

Each part follows the same shape (architecture-mentor skill): **the problem**, **the choice**, **why**, and **the simpler alternative** we did not take. If you only have 10 minutes, read sections 1, 4, 8 and 16.

## 1. The big picture

eTrainTicket is **two apps and four outside services**:

| Part | Technology | Hosted on (BR-47) | Job |
|---|---|---|---|
| Frontend | React (Vite), JavaScript, Tailwind, React Router | Vercel | Screens: search, seat map, checkout, tickets, staff portals |
| Backend API | Node.js (CommonJS), Express, Prisma, Zod, JWT, bcrypt | Render | All business rules, all data access, jobs, real-time pushes |
| Database | PostgreSQL | Supabase | The **truth**: users, trips, bookings, seat reservations |
| Cache / limits / locks | Redis | Upstash in Singapore (development, demo), container (CI) | Speed only: cache, rate limits, a first-gate lock. Never the truth (BR-31) |
| Payment | SSLCommerz and shurjoPay, both **sandbox** | external | Card / mobile payment page |
| Email | Saved in `EmailLog` and shown on `/email`. No real email is sent (BR-28). Nodemailer + Ethereal only on a PC, optional | in the app | Confirmation and feedback emails |

```mermaid
flowchart LR
  U[Browser: React app] -->|HTTPS /api via Vercel rewrite| API[Express API on Render]
  U <-->|Socket.IO direct| API
  API --> DB[(PostgreSQL Supabase)]
  API --> R[(Redis)]
  API --> PAY[SSLCommerz sandbox]
  API --> MAIL[Ethereal, only on a PC]
  PAY -->|IPN webhook| API
```

One rule explains most of the design: **the database protects correctness, everything else only helps.** Redis, the frontend and the application code can all be wrong or down; the database constraints still make double booking, a 5th ticket in a day, or a 6th standing passenger impossible.

## 2. Guiding principles (karpathy-guidelines applied)

1. **Simple first.** One backend, one frontend, one database. No microservices, no message broker, no DI container. A pattern is added only for a real problem we can name (section 16).
2. **The database is the guard** (CLAUDE.md section 8). Every "never more than N" rule becomes a constraint the database itself checks.
3. **Business math is pure functions.** Fare, segments, quota, refund slabs, booking-window moments and the state machine are plain functions with no database and no clock inside. They are easy to unit test with exact numbers from BUSINESS_RULES.md.
4. **Time is injected.** Code asks a `clock` for "now", so tests use a fixed fake clock (refund slabs, 8-minute holds, feedback email +1 h).
5. **Verifiable success.** Every architecture promise in this file maps to a test type in section 12.

## 3. Repository layout

Problem: two apps plus end-to-end tests in one public repo (R29), easy to understand for a beginner.
Choice (AD-01): three plain folders, each with its own `package.json`. No npm workspaces, no monorepo tool.

```
eTrainTicket/
├─ backend/
│  ├─ prisma/
│  │  ├─ schema.prisma          # tables, relations, unique constraints, indexes
│  │  ├─ migrations/            # generated SQL + our hand-added CHECK constraints
│  │  └─ seed.js                # idempotent, Zod-validated seed from ../data
│  ├─ src/
│  │  ├─ app.js                 # builds the Express app (no listen) so Supertest can use it
│  │  ├─ server.js              # starts HTTP + Socket.IO + cron jobs
│  │  ├─ container.js           # "composition root": creates the services and connects them
│  │  ├─ config/                # env.js (Zod-validated env), business constants (rates, coach counts, hold minutes, quota cutoff)
│  │  ├─ routes/                # URL + middleware list only
│  │  ├─ controllers/           # read req, call one service, send res
│  │  ├─ services/              # business rules and transactions
│  │  ├─ repositories/          # all Prisma / SQL
│  │  ├─ domain/                # PURE functions: fare, segments, quota, refundPolicy, bookingStateMachine, coachClasses, seatLayouts, nightTrain, salesWindow
│  │  ├─ adapters/              # payment/ (sslcommerz, shurjopay, testGateway, and companyApi for the shared parts), refund/ (simulated)
│  │  ├─ middleware/            # auth, requireRole, requireVerified, validate(zod), rateLimit, clientIp, errorHandler
│  │  ├─ validators/            # Zod request schemas
│  │  ├─ events/                # in-process event bus (the listeners are in realtime/)
│  │  ├─ realtime/              # Socket.IO server, rooms, auth handshake, timers of the holds
│  │  ├─ jobs/                  # node-cron schedules; each job only calls a service
│  │  └─ lib/                   # prisma and redis clients, cache, seat lock, rate limiter, mailer, email and SMS sender, errors, logger
│  ├─ live/                     # waits for a deployment and checks the live website
│  └─ tests/                    # unit/, integration/, api/ (also the races), load/ (k6), helpers/
├─ frontend/
│  └─ src/  (section 6)
├─ e2e/                         # Playwright tests + config
├─ data/                        # stations.json, trains_updated.json (read-only templates)
├─ docs/                        # ARCHITECTURE*, BUSINESS_RULES, REQUIREMENTS_TRACE, LEARNING_LOG, learn/, graph/ (Graphify)
└─ .github/workflows/           # ci.yml, e2e.yml, deploy.yml
```

Why layer folders (`services/`, `repositories/`) and not feature folders (`booking/`, `auth/`)? For a beginner, seeing the five layers as five folders makes the flow obvious, and CLAUDE.md section 8 is written in layers. Files are named by feature inside each layer: `booking.service.js`, `booking.repository.js`. If the project grows a lot, switching to feature folders later is a mechanical move.

## 4. Request flow: Route → Controller → Service → Repository → Database

Think of a restaurant:
- **Route** = the door sign: "orders go to counter 3". It only maps a URL to a controller and lists the checks (middleware) on the way.
- **Controller** = the waiter: takes the order (request), passes it to the kitchen, brings back the plate (response). Never cooks.
- **Service** = the chef: knows the recipes (business rules). Does not care whether the order came from a website, a test or a cron job.
- **Repository** = the store room keeper: the only person who touches the shelves (database).
- **Database** = the shelves, with locks on the doors.

| Layer | Allowed | Not allowed | Example file |
|---|---|---|---|
| Route | URL, HTTP method, middleware order | any logic | `routes/booking.routes.js` |
| Middleware | auth, role, Zod validation, rate limit, visitor address | business rules | `middleware/requireRole.js` |
| Controller | read `req.params/body/user`, call **one** service method, choose status code | business logic, Prisma | `controllers/booking.controller.js` |
| Service | business rules, transactions, calling pure domain functions, emitting events | `req`, `res`, raw SQL | `services/hold.service.js` |
| Domain | pure calculations | DB, network, `Date.now()` | `domain/fare.js` |
| Repository | Prisma queries, `$queryRaw` for `FOR UPDATE`, mapping DB errors to app errors | business decisions | `repositories/reservation.repository.js` |
| Database | constraints, locks, transactions | | PostgreSQL |

### Worked example: `POST /api/bookings`

```
Route       auth, requireVerified, rateLimit('HOLD'), validate(holdSchema), controller.hold
Controller  bookingService.hold(req.user.id, req.body) -> 201
Service     checks trip, sale and fare, takes the Redis lock, opens ONE transaction, calls repositories with the same tx
Repository  lockUser, lockCoaches  -> $queryRaw SELECT ... FOR UPDATE
            addTickets, takeQuota  -> false when the limit is reached
            insertBooking          -> fails if a seat and segment is taken (PRIMARY KEY)
Database    commits all or nothing
```

**How a transaction crosses layers.** A service starts `prisma.$transaction(async (tx) => { ... })` and passes `tx` into every repository call. Each repository function takes `tx` as its first argument (or the normal client when no transaction is needed). That is how five repository calls become one all-or-nothing unit while SQL still lives only in repositories.

**Errors.** Services throw small error classes from `lib/errors.js` (`ValidationError` 400, `UnauthorizedError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflictError` 409, `TooManyRequestsError` 429). Repositories translate database errors (Prisma `P2002` unique violation, PostgreSQL `23514` CHECK violation) into `ConflictError` with a clear message. One `errorHandler` middleware turns any error into the same JSON shape: `{ "error": { "code": "SEAT_TAKEN", "message": "...", "details": {...} } }`. Unknown errors become 500 without leaking stack traces.

## 5. Backend architecture

- **`app.js` vs `server.js`.** `app.js` only builds the Express app, so Supertest can test it without opening a port. `server.js` starts listening, attaches Socket.IO and starts cron jobs.
- **Composition root (`container.js`).** Services are created by factory functions that receive what they need, for example `createBookingService({ prisma, seatLock, bookingLifecycle, events, now })`. `createServices()` in `container.js` builds and connects all of them. `createApp(services)` adds only HTTP. So the API, the live updates and the jobs use the same services (AD-44), and tests pass another clock or mailer. This is plain Dependency Inversion without any library (AD-03).
- **Config.** `config/env.js` validates `process.env` with Zod at startup and stops the app if something is missing (fail fast). Business constants (`RATE_PER_KM`, `DEFAULT_COACH_COUNTS`, `HOLD_MINUTES = 8`, `PAYMENT_EXTRA_MINUTES = 2`, `QUOTA_CUTOFF = 0.65`, `SERVICE_CHARGE_PAISA = 2000`, standing limit 5, seat change 50 taka and 5 min) live in `config/business.js`, copied exactly from BUSINESS_RULES.md, each with its BR number in a comment.
- **Validation.** Every request body, query and params object is checked by a Zod schema in `validate()` middleware before the controller runs. Services may re-check business conditions (for example "from stop is before to stop on this train").
- **Jobs (node-cron, BR-37).** Each job is a tiny file that calls one service method, so the same logic is tested without cron:

| Job | Schedule | Calls |
|---|---|---|
| expire holds | every minute | `bookingLifecycle.expireOverdue()` |
| poll pending payments | every minute | `paymentService.checkOpenPayments()` (R10.5) |
| send emails | every minute | `emailOutbox.sendDue()` (R11) |
| end seat changes that nobody has paid | every minute | `seatUpgradeService.expireOverdue()` (R8.6) |
| generate trips | daily 03:00 Asia/Dhaka, and at every server start | `generateTrips(prisma, now)` (BR-13) |
| cancel the bookings of cancelled trips | every minute | `tripCancellationService.cancelBookings()` (R22.11) |
| pay refunds back (simulated) | every minute | `refundService.payDue()` (BR-41) |

  Built (`src/jobs/index.js`): expire holds and generate trips (P4), ask for open payments (P5), send emails (P6), cancel the bookings of cancelled trips and pay refunds back (P7). All run once when the server starts, too. A job skips a run if its previous run is still busy (`noOverlap` of node-cron). All are safe on two servers at the same time, because the database decides.
- **Real-time (Socket.IO, BR-29).** `realtime/seatUpdates.js` owns the Socket.IO server. The line needs the access token. A page sends `watch` with its trip, and joins the room `trip:<tripId>` (AD-45). `realtime/holdTimers.js` ends each hold right after its last second (AD-46). Both are started only by `server.js`. Services never call Socket.IO; they emit events (section 11).
- **Logging.** Everything goes through `lib/logger.js`. It hides emails, phone and NID numbers, tokens and database passwords, and prints only the last line of a database error, because the other lines have the values of the request (AD-97). ESLint does not allow `console` in `src/`.

## 6. Frontend architecture

```
frontend/src/
├─ main.jsx, App.jsx          # router + providers
├─ routes/                    # route table, ProtectedRoute, RoleRoute
├─ api/                       # apiClient.js (fetch wrapper) + one file per backend area (auth.api.js, search.api.js, ...)
├─ context/AuthContext.jsx    # current user + access token (in memory only)
├─ hooks/                     # useApi (loads data for a page), useSubmit, useCountdown, useReturn
├─ features/                  # one folder per area: auth, search, trains, booking, payment, ticket, profile,
│                             #   feedback, email, sms, admin, organizer, counter, tte, staff, home, notFound
├─ components/                # shared UI: Layout, Header, Button, Card, Notice, SideLayout, FormPage, TextField, ConfirmButton, LoadState, PagedList, ...
└─ lib/                       # dates.js: days and times in Asia/Dhaka
```

- **Routing.** React Router with three kinds of routes: public (search, train info, login), logged in (`ProtectedRoute`: checkout, tickets, profile), and role pages (`RoleRoute roles={['ADMIN']}` and so on, R1.7). The backend still checks every request; frontend guards are only for a good user experience.
- **Server data.** Plain `fetch` through `apiClient.js` plus small custom hooks with `loading / error / data` state. No extra data library now (TanStack Query would be a later, approved addition if caching on the client becomes painful).
- **API client.** Adds `Authorization: Bearer <accessToken>`, sends `credentials: 'include'` so the refresh cookie travels, and on a 401 calls `/api/auth/refresh` **once**, then repeats the original request. Requests that fail together share one refresh (`api/session.js`). If the refresh gets a 401, the user is logged out; a network error does not log out.
- **Local development.** `npm run dev` uses a Vite proxy that passes `/api` to `http://localhost:3000` (the browser tests set another address with `BACKEND_URL`). It is the local version of the Vercel rewrite (AD-11), so the backend needs no CORS setup for `/api`.
- **Seat map.** The backend sends the coach layout as a grid of cells (`SEAT`, `BERTH`, `EMPTY` for door/washroom, BR-45) plus each seat's state for the user's segment. The `SeatMap` component only draws what it receives; it never decides availability. Colours (R26, BR-44): available = white, selected by me = dark, in progress (held by others) = green, booked = orange, each with a text label or icon too for accessibility. Tailwind theme tokens `seat-available`, `seat-selected`, `seat-held`, `seat-booked` keep colours in one place.
- **Live updates.** `api/liveSeats.js` opens the line, and `useLiveSeats(tripId, reload)` uses it on the seat page. On `seats.changed`, the page loads the seat map again, at most once per second. Loading again (instead of changing colours from the message) is simpler and always shows the truth of the server. The same happens after every new connection (R13.2). When the server refuses an old token, the page gets a new one first.
- **Chosen seats.** They live only in the seat page, until "Continue". `seatSelection.js` compares them with the newest seat map. Seats that somebody else has now open the pop-up (Sakib, 2026-12-15).
- **Page changes.** `PageHeading` is the h1 of every page. It sets the title of the browser tab, and moves the focus to the heading, so a screen reader reads the new page. `BrokenLink` is the page for a wrong or old address.
- **One look.** `index.css` has the colours with a meaning (`brand`, `danger`, `line`). `Button`, `Card`, `Notice` and `TextLink` are the only places for the look of buttons, white boxes, coloured boxes and links. Only the test payment page has its own look, because it plays another company.
- **Next step.** `SideLayout` and `StickyBar` show the price and the next button beside the seats on a computer, and at the bottom of a phone. It is one element, not two.
- **Menus.** `useDisclosure` opens and closes the phone menu and the account menu. It closes with Escape, a click outside, the Tab key, and on every new page.
- **Coming back.** `useReturn` loads the bookings again when the user comes back to the tab, the window or the internet.
- **Countdown.** `useCountdown` gets the remaining time from the server and compares with the clock at every tick, so a hidden tab or a sleeping PC shows no wrong time.
- **Login for the search (AD-38).** `/search` is a protected page. The login remembers the whole address and comes back to the same search. The home page shows guests the way to the login. Stations, trains and timetables stay public.
- **Recent searches (BR-35).** The last 5, from the API. Guests have none, because the search needs a login.
- **Validation.** Forms do light checks for fast feedback (required fields, phone format); the backend's Zod schemas are the authority.

## 7. Database architecture

### 7.1 Main tables (small example first)

A trip is "train 701 on 20 May". It has stops 0..N. The leg between stop `i` and stop `i+1` is **segment `i`**.

```
Train 701 stops:  0 CGP ── 1 Feni ── 2 Laksam ── 3 Cumilla ── 4 DAC
Segments:             s0        s1          s2           s3
Booking CGP → Laksam uses s0, s1.   Booking Laksam → DAC uses s2, s3.   Same seat, no overlap: both allowed.
Booking Feni → Cumilla uses s1, s2: overlaps both, so it is refused for that seat.
```

| Group | Table | Key columns | Notes |
|---|---|---|---|
| Reference | `Station` | `code` unique, `nameEn`, `nameBn` | 225 rows from `stations.json` |
| | `Train` | `number` unique, names, `offDay`, `isNightComputed`, `isNightOverride`, `isSpecial` | 122 seeded + holiday trains of the organizer (BR-10, BR-16). **CHECK: `isSpecial` exactly for the numbers 901 to 999** |
| | `HolidayTrain`, `HolidayTrainCoach` | `trainId` PK, `firstDate`, `lastDate`, `createdAt`, `removedAt` / `trainId`, `classCode`, `count` | the period and the coaches of a holiday train (R2.3, AD-77). **CHECK: the period is in the right order, 1 to 21 coaches of a class** |
| | `TrainStop` | `trainId`, `stopIndex`, `stationId`, `km`, `arriveMin`, `arriveDayOffset`, `departMin`, `departDayOffset` | unique (`trainId`, `stopIndex`) and (`trainId`, `stationId`); a `+1` time has day offset 1 (AD-18) |
| Running | `Trip` | `trainId`, `serviceDate`, `departureAt`, `specialOccasion`, `cancelledAt`, `cancelReason`, `cancelledById`, `removedAt` | unique (`trainId`, `serviceDate`) so trip generation is idempotent. CHECK: a reason exactly when cancelled. `specialOccasion` = a trip of a holiday train; only these can have `removedAt` (AD-79). Where the train is now is not saved: the timetable says it (AD-93) |
| | `Coach` | `tripId`, `classCode`, `code` (`KA`, `KHA`..., `XTRA-KA`), `position`, `planId`, `removedAt`, `seatCount` | unique (`tripId`, `code`) and (`tripId`, `position`) **of the coaches that are not removed** (partial unique indexes). `planId` not null = XTRA coach (AD-72, AD-73) |
| | `ExtraCoachPlan` | `trainId`, `classCode`, `coachCount`, `firstDate`, `lastDate`, `createdAt`, `removedAt` | XTRA coaches of a train for a period (R25.1, AD-72). **CHECK: 1 to 5 coaches, at most 30 days** |
| Users | `User` | `email`, `phone`, `nid` all unique, `passwordHash`, `role`, `isVerified` | R1.2 uniqueness is a DB constraint |
| | `RefreshToken` | `userId`, `sessionId`, `tokenHash` unique, `tokenVersion`, `expiresAt`, `revokedAt` | rotation and revoke (BR-04) |
| | `OtpCode` | `userId`, `purpose`, `codeHash`, `expiresAt`, `attempts`, `newValue` | unique (`userId`, `purpose`): a new code replaces the old one, and a used code is deleted |
| Booking | `Booking` | `userId` (null for counter), `channel`, `customerNid/Name/Phone`, `tripId`, `class`, `fromStopIndex`, `toStopIndex`, `status`, `purchaseDate`, `expiresAt`, `arrivalAt`, `totalPaisa`, `pnr` unique | one trip + one class (BR-25). Built in P4: the columns of online bookings, with `usesQuota` and `paymentStartedAt`. P6 adds `pnr` (**CHECK: a CONFIRMED booking always has one**) and `arrivalAt`. P8 adds `channel`, the customer and `soldById` (**CHECK: an account, or a customer and a seller, never both**) and `isStanding` (**CHECK: only in a normal SHOVAN coach, without a quota**). The others follow with their features |
| | `BookingSeat` | `bookingId`, `coachId`, `seatNumber` (null when standing), `basePaisa`, `serviceChargePaisa` | one row = one ticket; fare **snapshot** so later changes never alter old tickets |
| Inventory | `SeatReservation` | `coachId`, `seatNumber`, `segmentIndex`, `bookingSeatId` | **PRIMARY KEY (`coachId`, `seatNumber`, `segmentIndex`)**: the double-booking guard. No `tripId`, because a coach belongs to one trip (AD-39) |
| | `DailyTicketCount` | `nid`, `purchaseDate`, `count` | PK (`nid`, `purchaseDate`), **CHECK `count BETWEEN 0 AND 4`** (BR-08) |
| | `QuotaAllocation` | `tripId`, `class`, `isExtra`, `boardingStopIndex`, `total`, `used` | PK (`tripId`, `classCode`, `isExtra`, `boardingStopIndex`), **CHECK `used BETWEEN 0 AND total`** (R7). The first booking creates the row (AD-40) |
| | `StandingCount` | `coachId`, `segmentIndex`, `used` | PK (`coachId`, `segmentIndex`), **CHECK `used BETWEEN 0 AND 5`** (BR-21) |
| | `StandingPassenger` | `tripId`, `nid` (person key) | **PK (`tripId`, `nid`)**: one standing ticket for each person on a trip (BR-21) |
| Money | `Payment` | `bookingId`, `upgradeId` (null = for the ticket), `idempotencyKey`, `provider`, `reference` (number of the company), `tranId` unique, `valId` unique, `amountPaisa`, `status`, `gatewayUrl`, `finishedAt` | unique (`bookingId`, `idempotencyKey`); **one `PAID` row per booking, and one per change to a seat** (partial unique indexes) |
| | `Refund` | `paymentId` unique, `reason`, `amountPaisa`, `deductionPaisa`, `status` (PENDING or PAID), `paidAt` | BR-11, BR-41. **CHECK: the refund is above 0, the deduction is not below 0, and PAID always has a `paidAt`** |
| Messages | `EmailOutbox` | `bookingId`, `type`, `stopIndex`, `toEmail`, `sendAfter`, `status`, `attempts`, `lastError`, `sentAt` | **unique (`bookingId`, `type`)** = never two of the same email (R11.4). `stopIndex` is 0, but for `SEAT_FREE` it is the stop from where the seat was free |
| | `SeatNotice` | `bookingId`, `stopIndex`, `createdAt` | key `bookingId` = one message "a seat is free" for each journey (AD-95). `stopIndex` = from where the seat was free |
| | `EmailLog` | `userId`, `toEmail`, `subject`, `text`, `status` (SENT or FAILED), `createdAt` | what was really sent, for the page `/email` (AD-64). Codes are hidden in `text`. Index (`userId`, `id`) |
| | `SmsLog`, `EmailLog` | phone or email, text | the simulated inboxes on `/sms` and `/email` (BR-01, BR-28) |
| | `SeatUpgrade` | `bookingId`, `coachId`, `seatNumber`, `fromStopIndex`, `status` (HELD, DONE, EXPIRED, RELEASED), `pricePaisa`, `createdAt`, `expiresAt`, `endedAt`, `doneById` (the TTE, only for cash) | BR-22. **One HELD or DONE row per booking** (partial unique index). CHECK: `endedAt` exactly when it is over |
| Feedback | `Feedback` | `bookingId` unique, `stars` (CHECK 1..5 or null), `review`, `complaint`, `createdAt` | ratings final (BR-27); **CHECK: not everything empty**, texts at most 1,000 letters. No `trainId`: the booking knows its train |
| | `TrainRating` | `trainId` PK, `starsSum`, `ratingCount` | updated in the same transaction as the feedback (AD-61); **CHECK: the sum is 1 to 5 times the count** |
| Helpers | `RecentSearch` | `userId`, from, to, class, date | last 5 (BR-35) |

The full entity diagram is in `docs/ARCHITECTURE_DIAGRAMS.md`. The real Prisma schema is written piece by piece in P1/P2/P4, each piece explained first (database-mentor skill).

### 7.2 Decision: no `Seat` row per trip (AD-05)

**Problem.** One trip has 981 or 1,021 seats (BR-42). With about 110 trips a day and 12 days always generated (BR-13), seat rows per trip would be about **1.2 million rows**, growing every day as history piles up. Supabase's free database is small.
**Choice.** Store the **8 seat layouts as config** (`domain/seatLayouts.js`, data from BR-45), store **coaches** per trip (about 21 rows per trip), and identify a seat by `coachId + seatNumber`. A Factory builds the seat grid from the layout when needed (R2.4, R27).
**Why it is safe.** The service checks the seat number against the layout before booking, and reservations still have a database unique constraint.
**Simpler alternative.** A `Seat` table per trip: easier to picture and gives a foreign key per seat, but about 100x more rows. We can switch later if you prefer it; the reservation design stays the same.

### 7.3 Money, time and IDs

- **Money (AD-09):** every amount is an integer in **paisa** (1 BDT = 100 paisa). `260 km × 135 paisa/km = 35,100 paisa`; fares are rounded up to whole taka exactly where BR-24 says; refund percentages (10%, 25%...) of a paisa amount stay exact. The UI formats paisa as taka. This is the same value as BR-23, only a different unit.
- **Time (AD-10):** moments are stored as `timestamptz` (UTC inside the DB). Calendar days that matter to rules (`serviceDate`, `purchaseDate`) are stored as `date` values calculated in **Asia/Dhaka** (UTC+6, no daylight saving). Stop times are minutes after midnight + a day offset, so `00:28+1` = 28 minutes + 1 day. Arrival and departure each have their own offset, because a train can wait across midnight (train 747: arrives 23:57, departs 00:00+1).
- **IDs:** auto-increment integers internally (readable in lessons); the PNR is a separate random 10-character value from `crypto.randomBytes` (BR-26), so ids are never guessable on tickets.

### 7.4 Constraints that Prisma cannot write

Prisma's schema supports unique constraints and indexes, but **not CHECK constraints**. We add them by creating the migration with `prisma migrate dev --create-only`, adding the `ALTER TABLE ... ADD CONSTRAINT ... CHECK (...)` lines to the generated SQL, then applying it. Each such line gets a comment and a test that proves the database refuses a bad value. (Prisma's documentation calls this "unsupported database features"; we use it only for rules that Prisma cannot write.) The first ones are in the migration `add_user_rules`: five CHECKs on `User` and a partial unique index that allows one admin.

### 7.5 Indexes (each with the query it speeds up)

| Index | Query |
|---|---|
| `TrainStop (stationId, trainId)` | search: "which trains stop at station A?" |
| `Trip (serviceDate)` + unique (`trainId`, `serviceDate`) | search by date; idempotent trip generation |
| primary key `SeatReservation (coachId, seatNumber, segmentIndex)` | the guard; also the seat map: "reservations of these coaches" |
| `SeatReservation (bookingSeatId)` | release a booking's rows |
| `Booking (status, expiresAt)` | expiry job: "HELD or PENDING_PAYMENT and past expiresAt" |
| `Booking (userId, arrivalAt, id)` | "My bookings": upcoming and past, page by page (R21.3) |
| `Booking (tripId, status)` | railway cancellation, TTE views |
| `Payment (status, createdAt)` | polling job |
| `Refund (status, createdAt)` | payout job: "not paid yet, and old enough" |
| `EmailOutbox (status, sendAfter)` | email job: "due and not sent" |
| primary key `Feedback (id)` | ADMIN feedback list, the newest first. Not every filter has an index: only the admin uses them |

### 7.6 Database connections

**Until P9: local PostgreSQL 16** (Sakib's decision, 2026-12-14: learn both). Two databases, `etrain_dev` and `etrain_test`, owned by the user `etrain_app`. `DATABASE_URL` and `DATABASE_URL_TEST` in `backend/.env` hold their addresses. No pooler, so no `DIRECT_URL` yet.

**Online (P9 part 3): Supabase, PostgreSQL 17, Singapore.** The project exists since 2026-12-17.

- **One address, the "Session pooler" on port 5432.** The direct address of the free plan works only with IPv6, which many networks do not have. The "transaction mode" (port 6543) is for servers that start and stop all the time; ours runs all the time (AD-108).
- **Two users (DB2).** `postgres` makes the tables and the backups. The app uses `etrain_app`, which can only read and write rows. `prisma/online/roles.js` makes it.
- **Always encrypted, with the certificate (DB4).** `lib/databaseConnection.js` decides by the address: everything that is not this PC needs both. There is no switch to forget.
- **At most 7 connections.** The free plan has 15. During an update, the old and the new server run together.
- **The tests never use Supabase.** The PC has `etrain_test`, and GitHub has its own PostgreSQL 17.

| Command (in `backend/`) | What it does |
|---|---|
| `npm run online:setup` | users, tables, rights, stations, trains, admin, trips. Safe to run again |
| `npm run online:check` | attacks our own online database; every attack must fail |
| `npm run online:start` | the server on this PC, with the online database |
| `npm run online:backup` | one file per day in `E:\eTrainTicket\backups`, the newest 14 stay |
| `npm run online:restore-test` | puts the newest backup into a new, empty server and looks at it |

### 7.7 Seeding and trip generation

- `prisma/seed.js` reads `data/*.json` with a small script, validates every record with Zod, and **upserts** by natural key (`Station.code`, `Train.number`), all in one transaction, so running it twice changes nothing. It never changes `isNightOverride`, which belongs to the organizer. In P2 it will also create the built-in admin from environment variables (R1.5).
- `generateTrips(prisma, now)` in `tripGeneration.service.js` creates one `Trip` per train per day except the off day, then its coaches (BR-42 counts, berths only for night trains, BR-16). It covers 12 days: today, the 10 days on sale, and one day that is not on sale yet, so a late job is no problem (BR-13). It uses one transaction per day. Unique (`trainId`, `serviceDate`) makes a second run harmless, also when two runs start together.
- **XTRA coaches (R25):** a new trip also gets the coaches of every plan for its day. The job locks the trains first (`FOR SHARE`), and the organizer locks the train too (`FOR NO KEY UPDATE`). So a plan and a new trip never miss each other (AD-75).
- **Holiday trains (R2.3):** the job also creates the days of every holiday train whose period has this date. It locks them with `FOR SHARE` in the same question, so a train that the organizer is just removing is left out. The organizer's request creates the days that are in the 12 days already.
- **Not created here:** `QuotaAllocation` rows. The total comes from a calculation, and the first booking of a station creates its row (AD-40). The first standing ticket creates the `StandingCount` rows in the same way.

## 8. Booking and seat inventory architecture

This is the heart of the system. It has to survive two people clicking the same seat in the same millisecond.

### 8.1 Segment-based inventory

- A booking from stop `i` to stop `j` occupies segments `i .. j-1` (R8.1). `domain/journey.js` has `getSegments()`, unit-tested.
- A seat is **available for a passenger** when it has **no reservation row in any of their segments**.
- One `SeatReservation` row is written **per seat per segment**. Holding seat KA-12 for CGP → Laksam writes 2 rows (s0, s1). This is what makes segment reuse (R8.2) automatic: Laksam → DAC needs s2, s3, which are free.
- **Rows exist only while the booking is active** (HELD, PENDING_PAYMENT, CONFIRMED). When a booking becomes EXPIRED or CANCELLED, its reservation rows are **deleted in the same transaction** as the status change. The history stays in `Booking` and `BookingSeat`.

  Why delete instead of keeping a status column on the row? Because then a **plain** unique constraint is enough. With a status column we would need a "partial" unique index (only for active rows), which Prisma's schema cannot express and which is harder to explain. (AD-06)

### 8.2 The six guards (what stops what)

| Risk | Guard in the database | How it fails | R / BR |
|---|---|---|---|
| Same seat, overlapping segments | PRIMARY KEY (`coachId`, `seatNumber`, `segmentIndex`) | the check before it answers 409 `SEAT_TAKEN`; the key is the last guard | R3.3, R8.3 |
| 5th ticket for one NID on one purchase day | `DailyTicketCount` CHECK `count <= 4`, changed with one atomic `INSERT ... ON CONFLICT DO UPDATE ... WHERE count + n <= 4` | no row changed → 409 `DAILY_LIMIT` | BR-08, R4 |
| Last seat of a station quota sold twice | `QuotaAllocation` CHECK `used <= total`, changed in the same way | no row changed → 409 `QUOTA_FULL` | R7.8 |
| 6th standing passenger in a coach segment | `StandingCount` CHECK `used <= 5`, one `INSERT ... ON CONFLICT DO UPDATE ... WHERE used < 5` over all the passenger's segments | fewer rows changed than segments → 409 `STANDING_FULL` | BR-21, R12.3 |
| Two standing tickets for one person on a trip | PRIMARY KEY of `StandingPassenger` | no row added → 409 `STANDING_TWICE` | BR-21 |
| One passenger changes to a seat twice (online and cash) | unique `SeatUpgrade` (`bookingId`) of the HELD and DONE rows | the lock on the booking answers 409 `PAYING_ONLINE` or `HAS_SEAT`; the index is the last guard | BR-22, R8.6 |

Why counters with CHECK constraints for the three limits? Two parallel requests for **different seats** never collide on the seat unique constraint, so the "count" rules need their own guard. An atomic `UPDATE count = count + n` makes the second request wait for the first one's row lock, then it sees the new value, and the CHECK refuses anything above the limit. The database itself says "no", so even a bug in our code cannot sell a 5th ticket. (AD-07)

**The counter must match reality.** Every flow that changes a booking's status goes through one function, `bookingLifecycle.transition(tx, booking, newStatus)`, which also adds or removes reservation rows and counter amounts. An integration test compares each counter with a real `COUNT(*)` after mixed operations.

**Simpler alternative for the daily limit:** lock a row with `SELECT ... FOR UPDATE`, then `COUNT` the active tickets and compare with 4 in JavaScript. No counter to keep in sync, but the database no longer refuses a 5th ticket by itself; only our code does. We prefer the CHECK because CLAUDE.md asks for database-level protection.

### 8.3 The hold transaction, step by step

Input (after Zod): trip, class, `fromStopIndex`, `toStopIndex`, list of `{coachId, seatNumber}` or a standing request.

Before the transaction (no locks held yet):
1. Load the trip and its stops. Compute segments, the sales-window phase (`salesWindow.phaseAt(trip, now)`: not open / advance window / open pool, BR-17) and the fare per seat (`fare.calculate(...)`, BR-23, BR-24). All pure functions.
2. Reject early with a clear message if the window rule says no (R7.1, R7.2, R7.5).
3. Try the Redis lock (`lib/seatLock.js`): one key for each seat and segment, all or none, for 5 seconds (R30, BR-31). If another request holds it, answer 409 quickly. **If Redis is down, skip this step**: it is only a fast first gate, not the protection.
4. **Lazy expiry:** end the holds of this trip and of this user whose time is over (BR-37). Each one in its own short transaction.

Inside **one** `prisma.$transaction` (all or nothing):
5. **Lock the user** (`SELECT nid FROM "User" ... FOR UPDATE`), and refuse when this user holds seats on another trip. Two holds on two trains share nothing else that could be locked (AD-41).
6. **Lock the coaches** involved: `SELECT id FROM "Coach" WHERE id IN (...) ORDER BY id FOR UPDATE` (`$queryRaw`, CLAUDE.md section 8). Two holds in the same coach now run one after the other. A coach that was removed while we waited answers 409 `COACH_REMOVED`. Locking in **ascending id order** prevents deadlocks.
7. **Overlap check:** read reservations for these seats and segments. If any exist, throw 409 with the name of the seat (a friendly message for the user).
8. **Daily limit:** upsert `DailyTicketCount (nid, today_in_Dhaka)` and add `n`, only while the sum is at most 4. The booking's `purchaseDate` is fixed here, at the **first hold**, and never changes, even if payment happens after midnight (BR-08, U11).
9. **Quota** (advance window only): add `n` to the boarding station's `QuotaAllocation`, only while it has enough.
10. **Standing ticket** (in place of steps 6, 7, 9 and 12): lock all SHOVAN coaches, choose the one with the fewest standing passengers, count the ticket (step 8), add 1 to `StandingCount` for every segment, and add the person to `StandingPassenger` (8.7).
11. Create `Booking` (HELD, `expiresAt = now + 8 min`, BR-09) and `BookingSeat` rows with the fare snapshot.
12. Insert the `SeatReservation` rows. The primary key is the **final** guard: if anything above had a bug, this insert still fails and everything rolls back.

After commit:
13. Release the Redis locks (only if the stored token is ours). Emit `seats.changed` (Socket.IO tells other viewers, R13) and `hold.saved` (starts the timer of this hold).

Why both a lock (step 6) and a unique constraint (step 12)? The **constraint is the guarantee**: it is impossible to break, even by a future bug or a forgotten code path. The **lock gives orderly behaviour**: the second user waits a few milliseconds, then gets a clear "seat KA-12 is taken" message from step 7 instead of a raw database error.

**Isolation level.** PostgreSQL's default, READ COMMITTED, is enough here, because every conflict goes through either a row lock or a constraint. `bookingRaces.test.js` proves it, with and without Redis.

**Lock order rule (deadlock prevention).** Every transaction takes locks in the same order: `Booking` or `User` row → `Coach` rows (ascending id) → `DailyTicketCount` → `QuotaAllocation` → `StandingCount` (ascending segment) → `StandingPassenger`. If PostgreSQL still detects a deadlock, it cancels one transaction, so there is never a half-written booking.

### 8.4 Booking lifecycle (State pattern, table form)

`domain/bookingStateMachine.js` is a table of allowed moves plus `assertCanMove(from, to)`:

| From | To | When |
|---|---|---|
| HELD | PENDING_PAYMENT | the user goes on to the payment. Only the first time, the end moves 2 minutes later (BR-09) |
| HELD | EXPIRED | 8 minutes passed (timer, lazy check or job) |
| HELD | CANCELLED | user releases the hold (R3.5) |
| PENDING_PAYMENT | CONFIRMED | validated payment success |
| PENDING_PAYMENT | HELD | gateway fail or cancel while hold time remains (**BR-15**) |
| PENDING_PAYMENT | EXPIRED | deadline passed |
| PENDING_PAYMENT | CANCELLED | user cancels before paying |
| CONFIRMED | CANCELLED | refund flow (R22), railway cancellation, or late-payment conflict (BR-15) |
| EXPIRED | CONFIRMED | only the BR-15 "late success" path, and only if the seats are still free (8.6) |

Note: R5.2 in REQUIREMENTS_TRACE.md was updated on 2026-12-11 to include `PENDING_PAYMENT → HELD` and the BR-15 late-success path (O-5, approved).

`transition()` in `bookingLifecycle.service.js` is the **only** place that changes `Booking.status`. The booking row is locked before (`SELECT ... FOR UPDATE`). It checks the table, updates the status, and in the same transaction gives back the seats, tickets and quota, or takes them again (EXPIRED → CONFIRMED). The emails come with P6.

### 8.5 Quotas and the sales window (R7)

- `domain/salesWindow.js`: sales open = 00:00 of the journey day at the boarding station − 10 days (changed 2026-12-15); open pool = origin departure − 48 h; online sales close 30 minutes before the train leaves the boarding station (BR-17).
- `domain/quota.js`: per class, eligible boarding stations are those within the first 65% of route km (BR-19); shares are proportional to distance to the terminal, floor rounding, remainder to the origin (BR-18). Results are seat **counts**. The used part is in `QuotaAllocation` (AD-40).
- Advance window: only journeys ending at the terminal are allowed, and each takes from its boarding station's quota. Open pool: quotas are ignored and any valid pair can book (BR-20). Because advance-window journeys always end at the terminal, the BR-20 rule "segment reuse only after the open pool" falls out naturally.
- XTRA coaches (R25) have their own quota, with the same formula (AD-74). When the organizer adds or removes one, the next booking saves the new total.
- A cancellation gives the quota back (`used = used - n`).

### 8.6 Payment success racing with expiry (R5.5, BR-15)

Every result locks the booking first, and then reads the payment again. A payment that already has a result changes nothing, so a repeated message cannot confirm twice (idempotent).

| The booking is | What a successful payment does |
|---|---|
| `PENDING_PAYMENT`, or `HELD` after a failed try | `CONFIRMED`. Also some seconds after the end, while the seats are still reserved |
| `EXPIRED` | **Transaction A** takes the seats, the daily tickets and the quota again, with the same guards as a hold → `CONFIRMED`. One guard says no, or the train has left: A rolls back, and **transaction B** saves a full refund (`LATE_PAYMENT_NO_SEAT`) |
| `CANCELLED` | Full refund (`RELEASED`) |
| `CONFIRMED` by another payment | Full refund (`SECOND_PAYMENT`) |
| any other, but the company says "risky" | Full refund (`RISKY_PAYMENT`). A hold with time left goes back to `HELD` |

The passenger is never charged without a seat. The database allows only one `PAID` payment per booking (a partial unique index).

### 8.7 Standing tickets and upgrades (R8.4–R8.6, R12, BR-21, BR-22)

**Built in P8 part 4 (2026-12-16):**

- A standing ticket is a `Booking` with `isStanding = true` and one `BookingSeat` without a seat number. It goes through the same hold, payment, refund and counter sale as a seat. Only the taking and the giving back are different.
- **Two guards:** `StandingCount` (at most 5 in a coach on each segment) and `StandingPassenger` (key `tripId` + person key: one for each person on a trip). Their rows follow the status of the booking, like `SeatReservation`.
- **The system chooses the coach** with the fewest standing passengers. For this, the sale locks all SHOVAN coaches of the trip, so the numbers that it reads are true (AD-86). There is no Redis lock: nobody chooses a place, so nobody must be sent away early.
- **Price:** `calculateFare()` with `isStanding`: half of the SHOVAN fare, at least 60 and at most 120 taka, and + 20 taka only online (BR-23).
- **Time:** `getStandingPhase()` in `domain/standing.js`: from 00:00 on the day before, and the end like a seat.
- **API:** `POST /api/bookings/standing` and `POST /api/counter/sales/standing`. The search and the seat map have the field `standing` with `phase`, `farePaisa` and `freePlaces`, or null.
- Late money (BR-15) gets the place in the same coach again, or everything goes back.

**Built in P8 part 5 (2026-12-17): the change from standing to a seat**

- **Where the train is:** `getTrainPosition()` in `domain/trainPosition.js` calculates it from the stop times in the database, with the day offsets, in Dhaka time. It gives the current stop, the next stop, and `seatsFrom`: the first stop from which a seat can be given away. Nobody presses a button, and nothing is saved (AD-93). The pages of the TTE ask again every 20 seconds.
- **A free seat** is asked for when it is needed (`findFreeSeats`): SHOVAN, no XTRA coach, free from `seatsFrom` to the destination, own coach first. No offer is saved, so no offer can be old (AD-89). Online, the system takes the first one. The TTE chooses one, and the choice is checked again after the locks (AD-94).
- **Online:** the first click holds the seat for 5 minutes (`SeatUpgrade` HELD and rows in `SeatReservation`), then the passenger pays 50 taka. **Cash:** the TTE does both in one transaction.
- **Guards:** the key of `SeatReservation` for the seat, and `SeatUpgrade_one_active_key` for the passenger: never online and cash together. `lockCoaches` lets two people look one after the other.
- **After the payment:** the same `Booking` and PNR. `isStanding` becomes false, the `BookingSeat` gets the seat, and the standing place is free for the rest of the route. It stays one ticket for the 4 per day. The email goes into the outbox in the transaction, and the SMS goes out after it.
- **"A seat is free":** a job asks every minute (`seatNotice.service.js`). For each running train between two stops, it looks at the standing passengers who have not got the message yet. When a seat is free, it saves a `SeatNotice` and the email in one transaction, and then sends the SMS. It holds no seat (AD-95).
- **Late money** gets the same seat if it is still free. If not, only the 50 taka go back, and the standing ticket stays.

### 8.8 Reading availability (no locks, never cached)

- **Seat map** (R3.1, R26): one query for the reservations of this trip + class that overlap the passenger's segments, joined to the booking status: CONFIRMED → `BOOKED` (orange), HELD/PENDING_PAYMENT of others → `IN_PROGRESS` (green), an own hold → `MINE` (dark), none → available. Seat maps are never cached (BR-30). Address: `GET /api/trips/:tripId/seat-map`, only with a login (AD-38). It also sends the train, the times, the price and free seats of every class, and how many tickets the user can still buy today. At most 120 requests per minute for each user.
- **Search counts** (R2.6): seats in class minus distinct seats with any reservation in the range, limited by the station quota during the advance window. The trains of a search are cached for 30 s (BR-30, AD-32); the free seats are counted again for every request. `seatAvailability.service.js` counts for both the search and the seat map, so they always show the same number (R14.2). The used quota is counted from the bookings, without holds that are over. The counter in `QuotaAllocation` decides only inside a hold.
- **Search date** (R2.8): the date is the departure date **from the boarding station**. With `+1` stop times, a trip of day D−1 can leave a later station on day D, so search looks at trips of D−1 and D and filters by the real boarding time.

## 9. Authentication and authorization

**Authentication = who are you. Authorization = what may you do.**

- **Register (R1.1, R1.2):** Zod checks formats (BR-03). Password hashed with bcrypt (cost 12). Unique email / phone / NID are DB constraints, so two parallel registrations with the same NID give one 201 and one 409.
- **Verify (BR-01, BR-02):** email OTP shown in a pop-up and on `/email` (no real email, AD-98); SMS OTP simulated (written to `SmsLog`; each user reads only their own messages, AD-25). OTPs are stored as a **hash with a secret key** (AD-22), work 10 minutes and allow 5 wrong tries, which the database counts. Unverified users can log in and search; `requireVerified` blocks booking.
- **Login (R1.4, BR-04):** phone + password → a 15-minute **access token** (JWT with `sub`, `sid` and `version`; the role is not inside, AD-21, AD-26) returned in the JSON body, and a **refresh token** (random string) in an `httpOnly`, `Secure`, `SameSite=Lax` cookie with `Path=/api/auth`. The frontend keeps the access token **in memory only** (never `localStorage`, so injected scripts cannot read it after a page load).
- **Refresh with rotation:** the DB stores only a hash of each refresh token. Each refresh issues a new one and revokes the old one. The old one works 10 more seconds, for two tabs or a lost answer (AD-28). If it is used after that, all of that user's logins end (stolen-token detection). Changing the password also ends all other logins (R21.2). Both raise `User.tokenVersion`, so old access tokens stop at once (AD-26).
- **Same-origin API (AD-11).** The frontend (Vercel) and backend (Render) live on different domains. Some browsers block cookies set by a different site, which would silently break the refresh cookie. Choice: a **Vercel rewrite** sends `https://<app>.vercel.app/api/*` to the Render backend, so the browser sees one site and the cookie is first-party. Socket.IO cannot go through that rewrite, so it connects to Render directly and authenticates with the access token in its handshake (no cookie needed).
- **Authorization (R1.6–R1.8, BR-05):**
  - `auth` middleware: verifies the JWT and reads the user → 401 if the token is missing, invalid, expired or has an old version, or this login has ended (AD-30), or the user is deleted.
  - `requireRole('ADMIN')`, `requireRole('COUNTER_STAFF')`, ... → 403 otherwise. It uses the role that `auth` has just read from the database, so a role change counts at once (AD-21). Every role can also do USER actions (one role per user).
  - **Ownership** checks live in services: a user can only see or cancel their own bookings. If not the owner, answer 404 (not 403), so ids cannot be probed.
  - The built-in admin is seeded from environment variables (R1.5). Only ADMIN can change roles.
- **Ticket verification (R19, BR-26):** `GET /api/tickets/:pnr`, for any logged-in role, at most 30 times per minute. It answers `{ result, ticket }`: `VALID` or `JOURNEY_OVER` with the ticket, `CANCELLED`, `REFUNDED` or `FAKE` without it. A false PNR is a normal answer and no error. NID and phone are masked (`*******1234`). Each place has a `type`: `SEAT` or `STANDING`. The QR code is the link `/verify-ticket?pnr=...`.

## 10. Payment architecture (SSLCommerz and shurjoPay sandboxes)

- **Adapter (AD-15).** `adapters/payment/` hides the payment service behind two functions: `createSession(payment)` gives the address of the payment page and the number of the company, and `findResult({ tranId, reference })` says what has become of a payment. The service does not know which payment service it uses. Built in part 1 of P5: `testGateway`, our own payment page for development, tests and CI. It refuses to run in production. Built in part 2: `sslcommerz` and `shurjopay` (real HTTP with Node's built-in `fetch`, so no SDK package). `createPaymentGateways` gives the service one adapter for each company that has settings.
- **The user chooses (AD-54).** `GET /api/payments/providers` lists the companies, and the ones that do not answer right now (AD-56). `Payment.provider` saves the choice, so the same company is asked about the result. Changing the company closes the open payment only when nobody has tried to pay there.
- **Addresses for the companies:** `ALL /api/payments/:tranId/return/:result` (the browser of the user, answer 303) and `POST /api/payments/:tranId/message` (server to server; only online, because a company cannot reach `localhost`). Nothing in these requests is believed.
- **Setup:** `docs/setup/payment-sandboxes.md`.
- **Flow:**
  1. `POST /api/bookings/:id/payments` with an `Idempotency-Key` header. The service locks the booking, moves HELD → PENDING_PAYMENT, and saves a `Payment` with its own unique `tranId`. After the transaction, it asks the adapter for the payment page, and returns the address.
  2. The browser goes to the payment page. It closes 1 minute before the end of the hold.
  3. The payment service sends us a message, and sends the browser back to the booking.
  4. A message is **only a reason to ask** (AD-52): `settle(tranId)` asks the payment service itself, and compares `tranId`, amount and currency with our `Payment` (R10.4). The answer of the payment service, and nothing from the message, changes the booking.
  5. Paid: section 8.6. Failed or cancelled: PENDING_PAYMENT → HELD while time remains (BR-15).
  6. **The job (R10.5)** calls the same `settle` every minute for every open payment. So a lost message changes nothing. After 24 hours without a payment it stops. Failed and cancelled payments are asked about for 1 more hour.
- **The deadline:** a hold lasts 8 minutes. Starting the payment moves `expiresAt` 2 minutes later, once (BR-09, corrected 2026-12-15). So a seat is never blocked for more than 10 minutes. A second try does not give more time.
- **Idempotency (AD-50):** the key is a column of `Payment`, unique for each booking. The saved payment is the saved answer. Two tabs with two keys get the same open payment.
- **Waiting time (BR-32):** `domain/holdWait.js` gets the old bookings of a user on one trip, and says until when the user must wait. Nothing is counted in a table of its own (AD-53).
- **Refunds:** refund amounts come from `domain/refundPolicy.js` (slabs as a data table, boundary = cheaper slab, BR-38). The payout is simulated in `adapters/refund/simulatedRefund.js` (BR-41), so a real refund API can be added later.

  **Cancel a ticket (R22.12, P7 part 1).** `GET /api/bookings/:id` has `cancellation`: the amount now, or why it is not possible. Then two steps:

```mermaid
sequenceDiagram
    actor U as User
    participant A as API
    participant D as Database
    participant J as Job (every minute)
    U->>A: POST /bookings/9/cancel/code
    A->>D: save the hash of a code for ticket 9
    A-->>U: simulated SMS with the code and the amount
    U->>A: POST /bookings/9/cancel { code, refundPaisa }
    Note over A,D: one transaction, or nothing
    A->>D: check the code, lock the booking, calculate again
    A->>D: CANCELLED, seats + quota + daily count back
    A->>D: Refund PENDING, email saved
    A-->>U: "Your refund is on its way"
    J->>D: refunds older than 10 minutes
    J->>J: payBack(refundId) to the company (simulated)
    J->>D: Refund PAID, email saved
```
- **Counter sales (BR-06):** the counter service reuses the same guards in one transaction and creates the booking directly as CONFIRMED with `channel = COUNTER` and a cash `Payment`. No gateway. The website and the counter share these guards in `seatSale.service.js` (AD-81). The limit of 4 is one row for each NID and day, for both (AD-82).
- **Counter refunds (BR-39):** the ticket needs the PNR and the whole NID. `counterRefund.service.js` locks the booking, checks again, and saves the refund as PAID with `paidById`. After a cancelled train, the refund stays PENDING until staff pays it: the payout job leaves out `CASH`.

## 11. Notification architecture

Three channels, one rule: **business code never calls Socket.IO, email or SMS directly.**

1. **Real-time pushes (Observer, AD-14).** Services emit events on a small in-process event bus (Node's built-in `EventEmitter`, no new package), **after the transaction commits**: `seats.changed` and `hold.saved`. Listeners send Socket.IO messages to rooms and set the timers of the holds. Emitting only after commit matters: if we pushed "seat booked" and the transaction then rolled back, screens would show a lie. Built in P4 (`events/eventBus.js`).
2. **Email (simple outbox, AD-13).** Inside the booking transaction we insert rows into `EmailOutbox`:
   - on CONFIRMED: `PURCHASE_CONFIRMATION` with `sendAfter = now`;
   - on CONFIRMED: `FEEDBACK_REQUEST` with `sendAfter = scheduled arrival at the passenger's own destination + 1 hour` (BR-27).
   Both are built (P6). The feedback email waits for days, so `isStillNeeded()` looks at the booking again when its time has come: a cancelled or already rated journey gets no email, and the row becomes CANCELLED (AD-62). When a user changes the email address, the waiting rows change too. A job every minute sends due rows through the email adapter (Nodemailer: Ethereal in dev, a fake sender in tests, Brevo SMTP in the demo, BR-28) and marks them SENT, or records the error and retries later (5 more times). `takeDueEmail()` takes one row with `FOR UPDATE SKIP LOCKED` and saves the time of the next try **before** it sends. So two servers never send the same email, and after a crash it is tried again (AD-58).
   This one table solves four real problems: the unique (`bookingId`, `type`) makes duplicates impossible (R11.4); a failed email never undoes a booking (R11.1); the feedback email is just a row with a future time, so no special timer is needed; and nothing is lost if the server restarts.
   **One way out (AD-64).** Every email goes through `emailSender.send()`, also codes and notices that are sent at once. It calls the email adapter, and then saves a copy in `EmailLog`. `GET /api/emails` shows users their own sent emails from the last 3 days. Emails that wait or have failed are not shown (Sakib, 2026-12-16).
3. **SMS (simulated, BR-01).** `smsSender.send()` writes to `SmsLog`. Each logged-in user reads their own messages with `GET /api/sms`, also in the demo (AD-25).

**Ratings (BR-27):** saving feedback with stars and updating `TrainRating.starsSum / ratingCount` happen in one transaction (`feedback.service.js`). The rating is **never cached** (AD-63): search and train page read it new for each request, with one question for all trains, so the next request shows the new average (R11.6).

## 12. Testing architecture

| Level | Tool | What | Where | Database |
|---|---|---|---|---|
| Unit | Jest | pure `domain/` functions: fare (exact BR-23 numbers, 371 and 196 BDT), segments, quota, refund slabs at every boundary, state machine, sales window, night train, seat layouts (counts 18/22/33/33/54/60/56/55, BR-45 grids) | `backend/tests/unit` | none |
| Integration | Jest | services + repositories against a **real test PostgreSQL**: transactions, CHECK and UNIQUE constraints, counters match `COUNT(*)`, seed idempotency, outbox | `backend/tests/integration` | test DB |
| API | Jest + Supertest | every endpoint: success, 400, 401, 403, 404/409, 429 (api-testing skill) | `backend/tests/api` | test DB |
| Concurrency | Jest | `Promise.all` of parallel requests: 10 users, 1 seat → exactly 1 winner; 3 + 2 seats, same NID, two trains → total ≤ 4; 10 standing in one coach → exactly 5; two upgrade accepts → 1 winner; payment vs expiry | `backend/tests/api`, in the file of each feature | test DB, real separate connections |
| Frontend | React Testing Library + Jest | components and hooks: seat map colours and labels, protected routes, forms | `frontend/src/**/*.test.jsx` | API mocked |
| End to end | Playwright | register → verify → login → search → seat → pay → ticket → cancel; staff portals | `e2e/` | full stack, our own test payment page |
| Load | k6 | search and hold endpoints (BR-33) | `backend/tests/load` | test DB, only on the PC |

Rules that make tests trustworthy:
- **Fake clock** injected everywhere time matters (no real waiting).
- **Test database:** `etrain_test` on the local PostgreSQL (and a PostgreSQL service container in CI). Docker is not needed. Before the run, Jest applies new migrations with `prisma migrate deploy`; each integration test file empties the tables it uses. The tests refuse any database whose name does not end in `_test`. Integration and concurrency tests run one file at a time (`--runInBand`) so tests do not disturb each other.
- **Concurrency tests need real parallel connections**, so the Prisma pool size in tests is set higher than the number of parallel requests.
- **Payments in automated tests use the fake adapter** (the sandbox is slow and sometimes down). The two companies are small fake HTTP servers (`fakeSslcommerz.js`, `fakeShurjopay.js`) that copy the real answers. A separate, manual run uses the real sandboxes before a release. Done for shurjoPay on 2026-12-15; not possible for SSLCommerz, because its sandbox was down.
- **Coverage:** reported in every CI run and saved for 7 days. There is no minimum that fails the run. `docs/learn/` is excluded from lint, tests and coverage.

## 13. CI/CD architecture

```mermaid
flowchart LR
  F[feature/* push] --> CI
  PRd[PR feature → dev] --> CI
  PRm[PR dev → main] --> CI
  CI[ci.yml: lint, build, unit+integration+API+concurrency tests, coverage] --> OK{green?}
  OK -->|merge to main, approved by Sakib| D[deploy.yml: online tables, Render, Vercel, live check]
```

- **`ci.yml`** (GitHub Actions) on every push and pull request (R28.5): backend job (`npm ci`, ESLint, Prettier check, `prisma generate`, `prisma migrate deploy` against a **PostgreSQL service container**, Jest with coverage, Redis service container) and frontend job (`npm ci`, lint, tests, `vite build`). `npm audit --audit-level=high` reports known vulnerable packages.
- **`e2e.yml`**: the Playwright tests, only on pull requests to `dev` and `main`, at the same time as `ci.yml`. Its own file, because a job in `ci.yml` that does not run on a push is shown as "skipped" (2026-12-15).
- **Branch protection** on `dev` and `main`: changes only by pull request, CI must be green. This enforces CLAUDE.md section 7 and BR-48 with GitHub itself, not only with discipline.
- **`deploy.yml`** (R28.6) starts when `ci.yml` is green on `main`: update the online tables (`online:migrate`), **Render deploy hook** with the tested commit, wait for this version, **Vercel deploy hook**, wait, and check the live website. Automatic deploys are switched off on both hosts. The secrets are in the GitHub environment `production`, which only `main` can use. The address of the owner of the database is only there, never on Render (AD-113).
- **The website on Vercel** (`frontend/vercel.json`): passes `/api` on to Render with the secret header, adds the security headers (CSP, `noindex`), and gives every other address to React Router. Guide: `docs/setup/deployment.md`.
- **Secrets** live in GitHub Secrets, Render and Vercel environment settings. `.env.example` lists every variable with fake values; `.env` is in `.gitignore` (BR-49: the repo is public).
- CI grows each phase; P0 starts with lint + one test per app.

## 14. Security strategy

| Threat | Defence |
|---|---|
| Stolen passwords | bcrypt hashes; generic "wrong phone or password"; login rate limit 20/min per visitor address (AD-96) and 10 wrong logins per 15 min per phone (BR-32); the same answer time for unknown phones |
| Stolen tokens | 15-min access JWT in memory; refresh token httpOnly + rotation + reuse detection; token version: all old tokens stop on a password change (AD-26) |
| CSRF on the cookie | cookie only sent to `/api/auth`, `SameSite=Lax`, same-origin via rewrite; all other APIs use the `Authorization` header, which browsers never add automatically |
| Bad input | Zod on every body, query and param; Prisma parameterised queries; `$queryRaw` only as a tagged template, never `$queryRawUnsafe` |
| Seeing other people's data (IDOR) | ownership checks in services; 404 for not-owned; random PNRs |
| Privacy | NID and phone masked in TTE / verify views; `lib/logger.js` hides them in the logs (AD-97); fictional data only |
| Fake payment callbacks | always re-validate with the gateway; amount and `tran_id` match; unique `valId`; idempotency keys |
| Abuse / brute force | Redis sliding-window rate limits (login, OTP, hold, search, BR-32); OTP attempts counted |
| Secrets in a public repo | env vars only; `.env.example`; no real credentials in README (BR-49) |
| Browser attacks | CORS allowlist (only our frontend), secure HTTP headers and a Content Security Policy (`vercel.json`), React escapes output by default (no `dangerouslySetInnerHTML`) |
| Vulnerable packages | `npm audit` in CI; few dependencies |

If Redis is down, or does not answer within 1 second, the rate limiter **counts in the memory of the server and logs a warning** (AD-27). Bookings keep working (BR-31), and breaking Redis does not switch off the limits. The database guards still protect correctness.

## 15. Performance strategy

- **Cache only read-heavy data** (BR-30), cache-aside helper `getOrLoad(key, seconds, load)` in `lib/cache.js`: stations, train info and timetable (1 hour), search results (30 s). Seat maps and train ratings are never cached (AD-63). If Redis is down, read from the DB (R14.3).
- **Indexes** for every hot query (section 7.5). Check slow queries with `EXPLAIN ANALYZE` in lessons.
- **Short transactions:** all calculations happen **before** the transaction; inside it only locks and writes. Locks are per coach, so different coaches and trips never wait for each other.
- **No N+1 queries:** Prisma `select` / `include` with only the needed fields; one query for a whole seat map.
- **Pagination** for history, admin lists and feedback. "My bookings" reads "10 rows after this one" and not "page 2" (AD-59).
- **Socket.IO rooms** per trip + class, so a change only reaches people looking at that coach class.
- **Load test** (k6, BR-33) for search and hold: `npm run test:load` in `backend/`. Targets: p95 below 800 ms for the search and below 1 second for a hold, less than 1% errors, no seat sold twice. Results: `docs/qa/P9-load-and-security-report.md`.
- Free hosting is slow to start after idle time; see open point O-2.

## 16. SOLID principles and design patterns (only the useful ones)

### SOLID, with the real place each one helps

| Principle | Plain meaning | Where it really helps here | How important |
|---|---|---|---|
| **S**ingle responsibility | one reason to change | Controller (HTTP), service (rules), repository (SQL), domain (math). Changing a refund slab touches only `refundPolicy.js` | High |
| **O**pen / closed | add without editing old code | A new coach class = a new entry in the layout config and the rate table; fare and seat-map code stay unchanged | Medium |
| **L**iskov substitution | a replacement must behave the same | `testGateway`, `sslcommerz` and `shurjopay` all have the form `PaymentGateway` (`createSession`, `findResult`). `payment.service.js` works with each of them and never asks which one it is | Medium |
| **I**nterface segregation | small interfaces | A `Mailer` has only `send()`. A `CacheStore` has only `get` and `set`, a `LockStore` only `lock` and `unlock`. So the memory versions for the tests are a few lines | Low (JavaScript has no interfaces; we document contracts in JSDoc) |
| **D**ependency inversion | depend on what you need, passed in | Services receive the database client, the payment gateways, the mailer, the stores and the clock (`now`) from `container.js`, so tests pass a fixed time and a fake gateway. The repositories are plain functions: a service imports them and gives them the client or the open transaction | High |

### Patterns we use (problem first)

| Pattern | Real problem it solves | Where | Simpler alternative and why not |
|---|---|---|---|
| **Repository** | keep all SQL in one place; services stay readable and testable | `repositories/` | Prisma calls inside services: mixes rules with queries (CLAUDE.md forbids it) |
| **Adapter** | outside services have different, changing APIs; we want one stable call and a fake for tests | `adapters/payment/`, `adapters/refund/`, `lib/mailer.js` | calling SSLCommerz directly from the service: cannot test without the internet |
| **State (table form)** | the booking has 5 states and only some moves are legal; illegal moves must be impossible | `domain/bookingStateMachine.js` + `bookingLifecycle.transition()` | `if` checks scattered in many services: easy to forget one. We use a **table**, not one class per state, because the states have no different behaviour, only allowed moves |
| **Factory** | 8 layouts with gaps for doors/washrooms must become exact seat grids and coach sets | `seatLayouts.buildCoachGrid(class)`, `coachComposition.buildCoaches(isNight)` | hand-written seat lists: 1,021 seats to type and check |
| **Observer (event bus)** | booking code should not know about Socket.IO | `events/eventBus.js`, listeners in `realtime/` | calling Socket.IO inside services: mixes concerns, breaks unit tests |
| **Outbox (simple)** | emails must be sent once, never undo a booking, survive restarts, and one must wait exactly 1 hour | `EmailOutbox` + job | sending inside the request: lost on failure or restart, duplicates on retry |
| **Strategy** | a payment is for a ticket or for the change to a seat. The way of the money is the same and difficult (second clicks, late money), only small steps are different | `services/payables.js`, used by `payment.service.js` | `if (upgradeId)` in every step: easy to forget one. Or a second payment service: two copies become different |
| **Unit of Work (via Prisma)** | several repository writes must succeed or fail together | `prisma.$transaction(tx => ...)` with `tx` passed down | separate writes: half-finished bookings |

### Patterns we deliberately do **not** use (yet)

- **Strategy for fares:** every class uses the **same formula**; only the rate differs. A rate table is data, not behaviour, so a Strategy class per class would be 8 copies of the same code. Same for refund slabs: a small table of slabs. If one day a class needs a truly different formula, a Strategy is the right refactor then. (The architecture-mentor skill listed Strategy as a candidate; this is the honest assessment.)
- **DI container, CQRS, event sourcing, microservices, message queues, generic base repository, Redlock:** each adds learning cost with no problem to solve at this size.

## 17. Architecture decision log

| ID | Decision | Section |
|---|---|---|
| AD-01 | Three plain folders (`backend/`, `frontend/`, `e2e/`), no workspaces | 3 |
| AD-02 | Layer folders, files named by feature | 3 |
| AD-03 | Manual dependency injection with factory functions in `container.js` | 5 |
| AD-04 | Business math as pure functions in `domain/`, injected clock | 2, 5 |
| AD-05 | Seat layouts as config + `Coach` rows; no `Seat` row per trip | 7.2 |
| AD-06 | One reservation row per seat per segment, deleted on release; plain UNIQUE constraint | 8.1 |
| AD-07 | Counter rows with CHECK constraints for daily limit, quotas, standing | 8.2 |
| AD-08 | Coach rows locked with `SELECT ... FOR UPDATE` in ascending id order; global lock order | 8.3 |
| AD-09 | Money as integer paisa | 7.3 |
| AD-10 | `timestamptz` for moments, Asia/Dhaka `date` for rule days | 7.3 |
| AD-11 | Same-origin API through a Vercel rewrite; Socket.IO direct with token | 9 |
| AD-12 | Hashed, rotating refresh tokens with reuse detection | 9 |
| AD-13 | Email outbox table + job (also schedules the +1 h feedback email) | 11 |
| AD-14 | In-process event bus, events emitted only after commit | 11 |
| AD-15 | Payment adapter with real (sandbox) and fake versions; fake in CI | 10, 12 |
| AD-16 | Idempotency keys in a DB table. **Replaced by AD-50** | 10 |
| AD-17 | Deploy through deploy hooks after green CI; auto-deploy off | 13 |
| AD-18 | Separate day offsets for arrival and departure. One shared offset cannot store trains 747 and 786, which wait at a station across midnight | 7.1, 7.3 |
| AD-19 | Local PostgreSQL for the work on the PC, Supabase for the website (P9) | 7.6, 12 |
| AD-20 | Tables and columns are added with the feature that uses them. (agreed by Sakib, 2026-12-14). | 7.1, 7.7 |
| AD-21 | The role is not in the JWT. It is read from the database on each request, so it is never an old role (Sakib, 2026-12-14) | 9 |
| AD-22 | Email codes are stored with HMAC-SHA256 and a key, not a plain hash: there are only 1,000,000 codes, so a plain hash can be solved in seconds (2026-12-14) | 9 |
| AD-23 | Rate limits: one Lua script per request in Redis (remove old, count, add), so two requests can never both take the last place (2026-12-14) | 14 |
| AD-24 | A password change deletes the other refresh tokens, it does not revoke them. A revoked token that comes back starts the stolen-token alarm and would also log out the current device (2026-12-14) | 9 |
| AD-25 | The simulated SMS are readable by the user who caused them, also in the demo. A real SMS service would never show codes in the app (Sakib, 2026-12-14) | 9, 11 |
| AD-26 | `User.tokenVersion` is inside every access token and refresh token row. Raising it ends all logins at once. Alternatives: shorter tokens, or a block list in Redis. Cost: one read by id per logged-in request (Sakib, 2026-12-14) | 9 |
| AD-27 | Rate limits fall back to a small store in memory while Redis is down, instead of no limits. With several servers, each one counts alone during that time (Sakib, 2026-12-14) | 14 |
| AD-28 | A replaced refresh token works 10 more seconds. Cost: a thief is not noticed in these 10 seconds. The logout deletes its token, so it cannot come back (Sakib, 2026-12-14) | 9 |
| AD-29 | Browser tests start their own servers on ports 3100 and 5174 with the test database and a fake mailbox (`backend/tests/helpers/e2eServer.js`). The mailbox is not in `src/`, so it can never go online (2026-12-15) | 12 |
| AD-30 | Each login has a `sessionId` in its refresh tokens and access tokens. The auth check needs an open row with it, so a logout ends all tokens of this login at once. The check is part of the user query, so it costs no extra query. Refresh and logout lock the rows of the login first (`SELECT ... FOR UPDATE`), so a logout never misses a new token (Sakib, 2026-12-15) | 9 |
| AD-31 | Open tabs tell each other about login and logout with `BroadcastChannel`. It is only for comfort; AD-30 is the protection. No replacement for old browsers (2026-12-15) | 6, 9 |
| AD-32 | The search cache holds only data that does not depend on the time: trains, times, seat totals. Fares and free seats are calculated for each request, so a saved search still closes at the right moment (2026-12-15) | 8.8, 15 |
| AD-33 | The search shows every train that runs, with 0 free seats when it cannot be booked. Only departed trains are hidden (Sakib, 2026-12-14) | 8.8 |
| AD-34 | The search asks for all trains with both stations in one query, and compares the order of the stops in JavaScript. Alternative: raw SQL that joins the stops twice. Not needed: about 40 ms with all 122 trains (2026-12-15) | 8.8 |
| AD-35 | The class dropdown uses `GET /api/trips`, which already sends the classes of every train. Alternative: an own address for the classes; it would run the same query again (2026-12-15) | 8.8 |
| AD-36 | The whole search is in the URL of the results page, so reload, back button and shared links work. The seat map (P4) opens with the same class (2026-12-15) | 8.8 |
| AD-37 | The seat layout has its own address, `GET /api/coach-classes/:code/layout`, and loads only when someone opens it. The frontend gets ready texts such as "UP-18", so the rules for berths stay in one place, the backend (2026-12-15) | 6 |
| AD-38 | The search and the seat map need a login. Stations, trains and timetables stay public. The search list in the browser of a guest is gone (Sakib, 2026-12-15) | 6, 8.8 |
| AD-39 | `SeatReservation` has no `tripId`. A coach belongs to one trip, so coach, seat and segment are already unique, and a wrong `tripId` is impossible (2026-12-15) | 7.1 |
| AD-40 | A quota row is created by the first booking of a station, not with the trip. Alternative: about 110 trips × 8 classes × stations, every day, mostly never used (2026-12-15) | 7.7, 8.5 |
| AD-41 | A hold first locks the row of the user. Only this stops two holds on two different trains at the same moment, because they share no seat, no coach and, before the first ticket of a day, no counter (2026-12-15) | 8.3 |
| AD-42 | Holds that are over end in their own transactions before the new hold, not inside it. So a failed hold never brings an old one back, and locks stay short (2026-12-15) | 8.3 |
| AD-43 | Jobs run in the server process and once at every start. Tests never start them, because only `server.js` does (2026-12-15) | 5 |
| AD-44 | `container.js` builds the services, and `app.js` only adds HTTP. The API, the live updates and the jobs must share one event bus, or a hold would tell nobody (2026-12-15) | 5 |
| AD-45 | One room per trip, not per trip and class: the page also shows the free seats of the other classes. Alternative: smaller rooms with fewer messages, but wrong numbers in the other classes (2026-12-15) | 5, 6 |
| AD-46 | A hold is over by its time, in every query. A timer for each hold only tells open pages, and the job only cleans up. Alternative: a job every 10 seconds asks the database 6 times as often, and is still later (Sakib: follow big ticket sites, 2026-12-15) | 5, 8.3 |
| AD-47 | The message says only "seats changed". The page asks for the seat map again. Alternative: send the new colours; but each user has another journey and other own seats, and a lost message would leave a wrong colour (2026-12-15) | 6, 11 |
| AD-48 | One component, `PageHeading`, sets the title of the browser tab and moves the focus, on every page. Alternative: a list of titles next to the routes; but a title like "Booking 9" is known only after loading (2026-12-15) | 11 |
| AD-49 | `Cache-Control: no-store` is set by the login check, so a new private route cannot forget it. Alternative: for every answer; but then the browser loads the public station list again each time (2026-12-15) | 9 |
| AD-50 | The idempotency key is a column of `Payment`, unique per booking. Alternative: a table for the keys of all requests (AD-16); but only the payment needs a key, and the payment itself is already the saved answer (2026-12-15) | 10 |
| AD-51 | The payment service is asked outside of the transaction. Alternative: inside; but then a slow payment service keeps database connections and locks, and the whole site waits (2026-12-15) | 10 |
| AD-52 | One function for the message, the return of the browser and the job: ask the payment service, then act. Alternative: trust a signed message; but then a lost message and a message need two different ways (2026-12-15) | 10, 14 |
| AD-53 | The waiting time is calculated from the old bookings. Alternative: a counter in Redis or in a table; but it could be lost, or not fit to the bookings (2026-12-15) | 10 |
| AD-54 | Two payment companies, and the user chooses. The company is a column of `Payment`. Alternative: one company in the settings; but then everything stops when its server is down, and old payments would ask the wrong company after a change (2026-12-15) | 10 |
| AD-55 | The server refuses to start with the address for real money, and with half of the settings of a company. Alternative: a warning in the log; but nobody reads it in time (2026-12-15) | 10, 14 |
| AD-56 | A payment company that does not answer is paused (circuit breaker, BR-50). The count is in the memory of each server. Alternative: in Redis, so all servers know it at once; but it is only a hint, and it must also work when Redis is down (2026-12-15) | 10 |
| AD-57 | The PNR is a random number in the database. Alternative: a signed code that can be checked without the database; but then a cancelled ticket would still look real, and the code would be much longer (2026-12-15) | 9 |
| AD-58 | An email is tried again when nobody knows if it was sent (a crash between sending and saving). So it may come twice, very rarely. Alternative: never try again; but then a ticket email could be lost (2026-12-15) | 11 |
| AD-59 | Lists continue after the last row that the user sees (keyset). Alternative: page numbers (`OFFSET`); but when a journey ends between two clicks, one row appears twice, and the database reads all rows before it (2026-12-15) | 15 |
| AD-60 | The app sets the time zone of every database connection to UTC (`lib/prisma.js`). Alternative: change the settings of PostgreSQL; but then each new computer must remember it, and a forgotten one saves wrong times without an error (2026-12-16) | 7.3 |
| AD-61 | The sum and the count of the stars are saved for each train (`TrainRating`), and one SQL statement adds to them. Alternative: calculate the average of all feedback for each search; simpler and always right, but slower with every new rating. The source stays `Feedback`, so the numbers can be calculated again at any time (2026-12-16) | 11 |
| AD-62 | The outbox asks "is this email still needed?" when it sends. Alternative: every place that cancels or rates also changes the email row; but one forgotten place would send a wrong email (2026-12-16) | 11 |
| AD-63 | Ratings are not cached. Alternative: cache them and delete the entry after each new rating; but a search result has many trains, and a failed delete would show an old rating. The read is one small question by primary key (2026-12-16) | 11, 15 |
| AD-64 | A copy of each sent email is in its own table `EmailLog`, without the verification codes. Alternative: use `EmailOutbox` for all emails; but its rows wait for a job and belong to a booking, and a code email has no booking and must go out at once (2026-12-16) | 11 |
| AD-65 | Longer time limits for the tests: website 30 s, server 60 s, browser 20 s for one check and 120 s for a test. Passwords keep bcrypt cost 12, also in the tests. Alternative: a lower cost in tests; but then the tests do not check what runs in production (2026-12-16) | 12 |
| AD-66 | The limits of the refund are rows in `REFUND_SLABS` (`business.js`), and `refundPolicy.js` finds the first row that fits. Alternatives: `if/else` for each limit (a new price list changes logic), or a Strategy class for each limit (4 classes with the same formula) (2026-12-16) | 10, 16 |
| AD-67 | The page sends the amount that the user has seen, and the server compares it with its own. When it is different, nothing is cancelled. The server never pays the amount from the page. Alternative: calculate only on the server; but then the user can get less than the page has said (2026-12-16) | 10 |
| AD-68 | Payout: first `payBack` at the company, then PAID in our database. When the server stops in between, the next run asks again with the same refund number. Alternative: first PAID; but then the money can be lost without a trace (2026-12-16) | 10 |
| AD-69 | `Payment.status` stays PAID after a cancellation. The payment did happen, and `Refund` says what went back. Alternative: REFUNDED; but this means a payment that never became a ticket (2026-12-16) | 7.1 |
| AD-70 | The railway cancels a trip in two steps: first `Trip.cancelledAt` in one UPDATE, then every booking in its own transaction, and a job finishes what is left. A hold and a payment read the trip with `FOR SHARE`, so no ticket is sold during the first step; buyers do not wait for each other. Alternative: one big transaction; but it locks hundreds of rows, and one problem stops everybody (2026-12-16) | 10 |
| AD-71 | If a trip is cancelled is never cached: the search asks the database each time, with one small query for all trains. Alternative: delete the cache entries; but one trip is in the searches of many pairs of stations (2026-12-16) | 10 |
| AD-72 | XTRA coaches are saved twice: a plan for the period, and a `Coach` row on each trip. The trips of later days do not exist yet, and the job makes their coaches from the plan. Alternative: only a plan, and calculate the coaches when somebody asks; but seats, locks and bookings need a real `Coach` row (2026-12-16) | 7.7 |
| AD-73 | A removed coach keeps its row and gets `removedAt`. Old bookings still point to it. The unique indexes count only the other coaches, so the code `XTRA-KA` is free again. Alternative: delete the row; but an expired booking with this coach would lose its seat name (2026-12-16) | 7.1 |
| AD-74 | Normal and XTRA seats of one class are two lines, with their own price and quota. The server sees at the coach which line it is, and refuses a booking with both. Alternative: a new class `SHOVAN_XTRA`; but then the layout, rate and name exist twice (2026-12-16) | 8.5 |
| AD-75 | Changes of XTRA coaches lock the train row, and the job that creates trips locks it with `FOR SHARE`. Two organizers cannot pass the limit of 5 together. The lock does not stop buyers. Alternative: a database rule; but a CHECK cannot count rows (2026-12-16) | 7.7 |
| AD-76 | Finding and cancelling a trip is one router, `staffTrip.routes.js`, under `/api/admin/trips` and `/api/organizer/trips`. Each area checks its own role. Alternative: the organizer uses the admin address; but then "everything under /admin is only for the admin" is not true any more (2026-12-16) | 9 |
| AD-77 | A holiday train is a normal row in `Train` with its own stops, plus a small table for the period. Search, seats, payment and tickets work without a change. Alternative: own tables for everything; but then each of these parts exists twice (2026-12-16) | 7.1 |
| AD-78 | The number of a holiday train comes after a table lock (`LOCK TABLE ... SHARE ROW EXCLUSIVE`), because the new row does not exist yet and cannot be locked. The unique number is the last guard. Alternative: try again after a unique error; but it is more code for something that happens a few times a year (2026-12-16) | 7.7 |
| AD-79 | A removed day keeps its `Trip` row and gets `removedAt`. Bookings that have ended still point to it. A buyer holds the trip with `FOR SHARE`, the removal with `FOR UPDATE`: so one waits for the other. Alternative: use `cancelledAt`; but then the search shows "Cancelled by the railway" (2026-12-16) | 7.1 |
| AD-80 | The page asks the server for the new times (`/holiday-trains/preview`). So the rule for times over midnight exists only once. Alternative: calculate in the browser; faster, but the two can become different (2026-12-16) | 6 |
| AD-81 | The website and the counter use one service for the checks and the locks of a sale (`seatSale.service.js`). Alternative: own checks at the counter; less to move, but two copies become different (2026-12-16) | 10 |
| AD-82 | The limit of 4 counts with a person key made from the NID: 17 digits (with the year of birth) count like the 13 digits without it. Alternative: the typed number; but then one person has two limits (2026-12-16) | 8.2 |
| AD-83 | Counter tickets are rows in `Booking` with `channel`, and no account. Alternative: an own table; but then the seat map, the ticket check and the cancelled trains need everything twice (2026-12-16) | 7 |
| AD-84 | `useSalesArea` reads from the address if the search and the seat page work for a passenger or for the counter. Alternative: own pages for the counter; but then the same seat map exists twice (2026-12-16) | 6 |
| AD-85 | A standing ticket is a normal `Booking` with `isStanding` and an empty seat number. Alternative: an own table; but then payment, refund, emails and the ticket check need everything twice (2026-12-16) | 8.7 |
| AD-86 | A sale of a standing ticket locks all SHOVAN coaches of the trip. So people are spread evenly, and nobody is refused while another coach has places. Alternative: no lock, and a new try in the next coach; faster with very many buyers, but more code (2026-12-16) | 8.7 |
| AD-87 | "One for each person" is an own table with the key (trip, person). It has a row only while the ticket is active. Alternative: a unique index on `Booking`; but the NID of an online buyer is in `User`, and an index cannot read two tables (2026-12-16) | 8.7 |
| AD-88 | **Replaced by AD-93.** "Arrived" was a button of the TTE (2026-12-17) | 8.7 |
| AD-89 | A free seat is asked for at the moment when it is needed, and no table of offers exists. Alternative: save one offer for each seat; but then offers get old, and the same truth is in two places (2026-12-17) | 8.7 |
| AD-90 | One payment service for tickets and for the change to a seat (Strategy, `payables.js`). Alternative: an own service for the 50 taka; but late money and second clicks need everything twice (2026-12-17) | 10, 16 |
| AD-91 | `EmailOutbox` has the stop of "a seat is free", so a late email can be stopped when the train is further. It is not part of the key any more: the message comes once for each journey (Sakib, 2026-12-16) | 11 |
| AD-92 | After an unpaid hold, the passenger waits 5 minutes before the next one. Without it, somebody could keep a seat for free the whole way. They can still pay the TTE. Confirmed by Sakib (2026-12-16) | 8.7 |
| AD-93 | The timetable says where a train is, and it is calculated for each request (Sakib, 2026-12-16). Alternatives: a button of the TTE, but then it stands still when nobody presses; or a job that saves the stop every minute, but then the same truth is in two places and can be old. Cost: a late train is not known | 8.7 |
| AD-94 | The TTE sends the seat that they have chosen, and the server checks it after the locks. The page shows free seats without a lock, so a seat can be gone: then the answer is 409, and the TTE chooses again. Alternative: lock the seat while the TTE looks; but then a closed page keeps a seat (2026-12-17) | 8.7 |
| AD-95 | The message "a seat is free" has its own small table, and a row is saved before the SMS goes out. Alternative: only the email row; but a customer of the counter has no email, and would get the SMS every minute. When the server stops between the row and the SMS, one SMS is lost. This is better than sending it twice (2026-12-17) | 8.7, 11 |
| AD-96 | Vercel sends a secret header (`X-Origin-Secret`), and only then the server believes the visitor address in `X-Forwarded-For` (`middleware/clientIp.js`). Alternative: `trust proxy` of Express; but Render has a public address, so anybody could go around Vercel with an invented address. Vercel writes the header with a `request.headers` transform in `vercel.json` and replaces one that a visitor sends (P9 part 4) (2026-12-17) | 13, 14 |
| AD-97 | One own logger that hides personal data, and an ESLint rule against `console`. Alternative: `pino`, which can do more, but also needs rules for what to hide (2026-12-17) | 14 |
| AD-98 | A mailer that sends nothing (`createDemoMailer`), and the code of a new account in the answer of the API. The interface `Mailer` stays, so a real mail company needs only one new function. Cost: the code proves nothing about the address (Sakib, 2026-12-16) | 8, 14 |
| AD-99 | Each page is an own file (`React.lazy`). The first load is 287 KB and not 457 KB. Alternative: one file; but then a passenger loads the pages of the TTE and the admin. Cost: an old tab can ask for a file that is gone, so there is a "Reload" message (2026-12-17) | 15 |
| AD-100 | On SIGTERM the server takes no new requests, answers the open ones, waits for the jobs, and then closes the database, at most 25 seconds (Render waits 30). Alternative: stop at once; but then somebody who pays during a new version gets an error (2026-12-17) | 13 |
| AD-101 | The live line checks `Origin` itself (`allowRequest`). The setting `cors` alone does not count for WebSockets (2026-12-17) | 9, 14 |
| AD-102 | Two health addresses: `/api/health` (is the server running?) and `/api/health/ready` (does the database answer?). Render asks the first one, because a restart does not repair a database (2026-12-17) | 13 |
| AD-103 | Unused database connections stay open for 5 minutes, not 10 seconds (`lib/prisma.js`). The load test showed why: after a quiet time, 30 people together waited 1.4 seconds, because all connections were opened again. Alternative: keep them open for ever; but then a database company that closes quiet connections causes errors. The pool has still at most 10 (2026-12-17) | 7, 12 |
| AD-104 | The load test starts the real app itself, on port 3300, with the test database and all 122 trains. The limits stay on: k6 sends the secret of Vercel (AD-96), so every test user has an own address. Redis is replaced by memory. Alternative: test the running server of Sakib; but that would fill the development database (2026-12-17) | 12 |
| AD-105 | `allRoutes.test.js` has a list of every address of the API, and tries each one as a guest, with every wrong role, with the booking of somebody else, and with strange input. Alternative: only tests for each page; but then a new address can be forgotten (2026-12-17) | 12, 14 |
| AD-106 | `app.js` makes one login check and gives it to all routes. It also counts all requests of the user (300 in a minute, in the memory of the server). Alternative: a limit on each route; but then a new route can forget it. **Changed on 2026-12-17 (Sakib): memory, not Redis.** One hit costs 5 Redis commands, and the free plan has 500,000 in a month. The price: after a restart, the count starts again, and two servers would count separately | 12, 14 |
| AD-107 | The error handler answers 4xx for all errors that Express marks as a mistake of the sender, and `text()` refuses the sign that PostgreSQL cannot save. Alternative: a check in each route (2026-12-17) | 12 |
| AD-108 | Online, the app and the migrations use the "Session pooler" of Supabase on port 5432. It replaces the old plan with the transaction mode and a `DIRECT_URL`. Reasons: it works with IPv4, migrations work too, and there is only one kind of address (2026-12-17) | 7.6 |
| AD-109 | `lib/databaseConnection.js` needs the certificate for every address that is not this PC, and ignores `sslmode` in the address. Alternative: a setting; but then one forgotten line sends passwords without protection (2026-12-17) | 7.6, 14 |
| AD-110 | The password of the app user is hashed on the PC (SCRAM-SHA-256, the method of PostgreSQL) before it goes to the database. Otherwise it would be in the log of Supabase (2026-12-17) | 7.6, 14 |
| AD-111 | Backups: `pg_dump` from the PC, started by the Windows Task Scheduler (Sakib chose the PC). The new file gets its name only when it is complete, and the newest 14 **files** stay. Alternative: delete by age; but after a long holiday, all backups would be gone (2026-12-17) | 7.6 |
| AD-112 | The PC and the website share one Upstash database with different names (`etrain:` and `etrain-online:`). The address of the database decides the name (Sakib, 2026-12-17) | 8 |
| AD-113 | GitHub changes the online tables before a deployment, with the address of the owner in the environment `production` (only `main`). Alternatives: Render does it, but then the owner password is on the server; or Sakib by hand, which is easy to forget (Sakib, 2026-12-17) | 13 |
| AD-114 | `deploy.yml` starts after `ci.yml` (`workflow_run`) and waits until the new version answers (`X-Commit`, `<meta name="commit">`). Alternative: the automatic deploys of Render and Vercel; but they start at the same time, without the tables first (2026-12-17) | 13 |
| AD-115 | Search engines do not show the website (`X-Robots-Tag`, `robots.txt`), so nobody thinks that it is the real railway (Sakib, 2026-12-17) | 13, 14 |
| AD-116 | The graph of the code (R17) is made by Graphify from a copy with only the files that Git knows, without any AI. Alternatives: run it in the project folder, but there are also `.env` files; or let an AI read the documents too, but that costs tokens and sends text away (Sakib, 2026-12-17) | 19 |
| AD-117 | The question of the health check is in `health.repository.js`. It was the only SQL outside the repositories. Alternative: leave this one line in the service; but a rule with one exception is hard to check (2026-12-17) | 4 |

## 18. Open points

**Answered by Sakib (2026-12-11):**
- **O-1. Purchase day across midnight. ANSWERED:** the **day of the first hold** counts (held 23:58, paid 00:03 → counts for the hold day). Recorded as U11 in BUSINESS_RULES.md (BR-08) and in REQUIREMENTS_TRACE.md R4.1.

**Technical points to settle in their phase:**
- **O-2. The free Render server sleeps after 15 minutes without a request,** so the jobs do not run while it sleeps, and the first visitor waits about one minute. Only the backend is on Render; the website on Vercel does not sleep. Sakib's idea (2026-12-16): **UptimeRobot** (free, every 5 minutes) asks `/api/health`. One server that is always awake needs at most 744 hours a month, and Render gives 750 for all free servers together, so there must be only one. Render's page about free servers says nothing for or against such requests. Set up in P9 part 4. Sources: [Render](https://render.com/docs/free), [UptimeRobot](https://uptimerobot.com/pricing/).
- **O-3. Small packages that will need your approval** when their task comes (CLAUDE.md section 2): `cookie-parser`, `helmet` and `jsonwebtoken` are **approved and added (2026-12-14)**; `cors` is not needed, because the API has the same origin (AD-11). `nodemailer` and `redis` are **approved and added (2026-12-14)**. `qrcode.react` is **approved and added (2026-12-15)**. Payment needs **no** SDK (built-in `fetch`).
- **O-7. Time zone of the database. DONE (2026-12-16):** every connection of the app uses UTC (AD-60), and a migration corrected the old times. Online, the user `etrain_app` has this setting itself, because a pooler may ignore it. `npm run online:check` looks at it.
- **O-6. Live updates online. BUILT (2026-12-17), tested online in P9 part 4:** the website opens the line directly to Render (`SERVER_HOST` in the settings of Vercel), and the server allows only our website there (AD-101). With two API servers, Socket.IO also needs its Redis adapter.
- **O-4. Prisma version. ANSWERED (2026-12-14):** Prisma 7.10.1 works with CommonJS when the schema uses the `prisma-client-js` generator. Version 7 needs a driver adapter (`@prisma/adapter-pg`) and does not read `.env` by itself (`src/config/loadEnv.js` does). `package.json` overrides its helper package `effect` with 3.22.6, because 3.20.0 has a known high-severity problem; remove the override when Prisma ships a fixed version.

**Document fix found while designing:**
- **O-5. DONE (approved 2026-12-11).** REQUIREMENTS_TRACE.md R5.2 now includes `PENDING_PAYMENT → HELD` (BR-15 fail/cancel) and the BR-15 late-success path, matching section 8.4.

## 19. Where each requirement lives

| Area | Requirements | Sections |
|---|---|---|
| Users, roles, portals | R1, R21 | 9, 6 |
| Trains, trips, search, info | R2, R18, R20, R24, R27 | 7, 8.8, 6 |
| Holds, limit, lifecycle, segments, quotas, standing | R3, R4, R5, R7, R8, R12, R25 | 8 |
| Fares | R9 | 5 (config), 8.3 |
| Payment | R10 | 10 |
| Emails, ratings | R11 | 11 |
| Real-time | R13 | 6, 11 |
| Cache, rate limits, Redis lock | R14, R15, R30 | 15, 14, 8.3 |
| Tests | R16 | 12 |
| Graphify | R17 | `docs/graph/` (BR-34); the Mermaid diagrams do not replace it |
| Verification | R19 | 9 |
| Refunds | R22 | 8.4, 10 |
| SOLID and patterns | R23, R28.1–R28.3 | 4, 16 |
| CI/CD, repo | R28.5, R28.6, R29 | 13 |
