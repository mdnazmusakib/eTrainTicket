# Requirements Traceability Matrix (R1 to R30)

> **Status of this document:** APPROVED by Sakib on 2026-12-11 (audit approval). Business decisions are recorded in `docs/BUSINESS_RULES.md` (`BR-xx`). Coding started on 2026-12-12; see the status columns below.
> **Source:** `docs/feature_and_all_noted.docx` (30 top-level numbered items = R1 to R30), the 8 images in `docs/seat-layouts/`, and the data files in `data/`.
> **Audit date:** 2026-12-11
> **Related files:** `docs/BUSINESS_RULES.md` (approved rules `BR-xx`, follow-up answers `U1` to `U11`), `docs/OPEN_QUESTIONS.md` (question history `Q-xx`) and `docs/IMPLEMENTATION_ROADMAP.md` (phases `P0` to `P9`).

## How to read this file

- **R-number** = one numbered item in the feature document, in the same order as the document. These IDs are stable: they never change, even if the document is edited later.
- **Sub-requirement** (for example `R7.3`) = one small, testable piece of an R-number.
- **Acceptance criteria** = sentences that a test (or a manual check) can prove true or false. Decided values come from `docs/BUSINESS_RULES.md` and are cited as `BR-xx`. Follow-up answers are cited as `U1` to `U11`; all were answered on 2026-12-11, so no business rule is open.
- **Test types:** `U` unit, `I` integration (service + real test database), `API` HTTP tests with Supertest, `E2E` Playwright in a browser, `C` concurrency, `L` load, `M` manual check.
- **Phase** = implementation phase from `docs/IMPLEMENTATION_ROADMAP.md`.
- **Status** values: `Not Started`, `In Progress`, `Done`. "Done" means the tests pass AND Sakib has confirmed it.

## Phase key

| Phase | Name |
|---|---|
| P0 | Project foundation (folders, lint, test runners, CI, docs) |
| P1 | Database and reference data (stations, trains, coach classes, seat layouts) |
| P2 | Users, authentication and roles |
| P3 | Trips, search, train information and fares |
| P4 | Seat map, seat hold, booking lifecycle and concurrency |
| P5 | Payment (SSLCommerz and shurjoPay sandboxes) |
| P6 | Tickets, verification and email notifications |
| P7 | Cancellation and refunds |
| P8 | Staff portals: organizer, counter staff, TTE, standing tickets and upgrades |
| P9 | Hardening: caching, rate limits, load tests, E2E, deployment (CD), final docs |

---

## 1. Summary matrix

| ID | Requirement (short) | Sub-reqs | Depends on | Main test types | Phase | Status | Code files | Test files |
|---|---|---|---|---|---|---|---|---|
| R1 | Users, verification, login, RBAC, admin, counter portal, TTE portal | R1.1 to R1.12 | R2, R4, R8, R19, R22 | U, I, API, E2E, C | P2 (portals P8) | Done | `auth.service.js`, `seedAdmin.service.js`, `middleware/`, `frontend/src/features/auth/`, `guards.jsx`, `counter.service.js`, `features/counter/`, `tte.service.js`, `features/tte/` | `auth.test.js`, `authMiddleware.test.js`, `seedAdmin.test.js`, `auth.test.jsx`, `account.spec.js`, `counter.test.js`, `counter.test.jsx`, `counter.spec.js`, `upgrade.test.js`, `tte.test.jsx`, `tte.spec.js` |
| R2 | Train and coach setup, segment search, intermediate route matching | R2.1 to R2.8 | R6, R7, R9, R24, R27 | U, I, API, E2E, L | P1, P3, P8 | Done | `seedReferenceData.service.js`, `tripGeneration.service.js`, `domain/seatLayouts.js`, `tripSearch.service.js`, `features/search/` | `seedReferenceData.test.js`, `tripGeneration.test.js`, `seatLayouts.test.js`, `travel.test.js`, `SearchPage.test.jsx`, `search.spec.js` |
| R3 | Seat selection with temporary hold | R3.1 to R3.5 | R2, R4, R5, R8, R13 | U, I, API, C, E2E | P4 | Done | `booking.service.js`, `seatMap.service.js`, `seatLock.js`, `SeatPage.jsx`, `BookingPage.jsx` | `booking.test.js`, `bookingRaces.test.js`, `seatMap.test.js`, `SeatPage.test.jsx`, `BookingPage.test.jsx`, `booking.spec.js` |
| R4 | Max 4 tickets per user per day, all trains (BR-08) | R4.1 to R4.3 | R1, R3, R5 | U, I, API, C | P4 | Done | `ticketCounter.repository.js`, `booking.service.js`, `seatSale.service.js`, `domain/nid.js` | `booking.test.js`, `bookingRaces.test.js`, `bookingRules.test.js`, `counter.test.js` |
| R5 | Booking lifecycle held → pending payment → confirmed / expired / cancelled | R5.1 to R5.5 | R3, R10, R22 | U, I, C | P4, P5 | Done | `domain/bookingStateMachine.js`, `bookingLifecycle.service.js` | `bookingStateMachine.test.js`, `bookingRules.test.js` |
| R6 | 8 seat categories, AC / Non-AC, berths only on night trains | R6.1 to R6.3 | R24, R27 | U, I | P1, P3 | Done | `domain/coachClasses.js`, `domain/nightTrain.js`, `domain/coachComposition.js`, `ClassField.jsx` | `coachClasses.test.js`, `nightTrain.test.js`, `coachComposition.test.js`, `SearchForm.test.jsx` |
| R7 | Quota rules: 10-day window, destination quotas, cutoff, 48-hour open pool | R7.1 to R7.8 | R2, R8, R9 | U, I, API, C | P3, P4 | Done | `domain/salesWindow.js`, `domain/quota.js`, `ticketCounter.repository.js` | `salesWindow.test.js`, `quota.test.js`, `travel.test.js`, `booking.test.js`, `bookingRaces.test.js` |
| R8 | Segment-based seat reuse and in-transit standing-to-seat upgrade | R8.1 to R8.6 | R3, R7, R12, R13 | U, I, C, E2E | P4 (8B in P8) | Done | `domain/journey.js`, `booking.repository.js`, `standing.repository.js`, `domain/trainPosition.js`, `seatUpgrade.service.js`, `UpgradePage.jsx` | `journey.test.js`, `booking.test.js`, `bookingRules.test.js`, `standing.test.js`, `trainPosition.test.js`, `upgrade.test.js`, `UpgradePage.test.jsx`, `tte.spec.js` |
| R9 | Coach class rates (BR-23), minimum billable distance, standing price | R9.1 to R9.6 | R2, R6, R25 | U, I | P3 | Done | `domain/fare.js` | `fare.test.js`, `travel.test.js` |
| R10 | SSLCommerz payment, hold, idempotency, webhook + polling, auto-release | R10.1 to R10.7 | R3, R5, R9 | U, I, API, C | P5 | In Progress | `payment.service.js`, `adapters/payment/`, `payment.routes.js`, `domain/holdWait.js`, `PaymentMethods.jsx` | `payment.test.js`, `paymentCompanies.test.js`, `sslcommerz.test.js`, `shurjopay.test.js`, `holdWait.test.js`, `payment.spec.js` |
| R11 | Purchase email, post-journey feedback email, public train rating (BR-27) | R11.1 to R11.6 | R5, R10, R20 | U, I | P6 | Done | `emailOutbox.service.js`, `emailOutbox.repository.js`, `lib/messages.js`, `feedback.service.js`, `frontend/src/features/feedback/` | `ticket.test.js`, `bookingRules.test.js`, `feedback.test.js`, `feedback.spec.js` |
| R12 | Standing tickets only in SHOVAN, max 5 per coach | R12.1 to R12.3 | R6, R8, R24 | U, I, C | P8 | Done | `domain/standing.js`, `standing.repository.js`, `seatSale.service.js`, `StandingPage.jsx` | `standing.test.js` (unit and API), `StandingPage.test.jsx`, `standing.spec.js` |
| R13 | Real-time seat map update | R13.1 to R13.3 | R3, R5, R26 | I, E2E | P4 | Done | `seatUpdates.js`, `holdTimers.js`, `liveSeats.js` | `seatUpdates.test.js`, `holdTimers.test.js`, `liveSeats.test.js`, `booking.spec.js` |
| R14 | Redis caching where necessary | R14.1 to R14.3 | R2, R20 | U, I, L | P3, P9 | Done | `lib/cache.js`, `lib/redisCacheStore.js` | `cache.test.js`, `redisCacheStore.test.js`, `travel.test.js` |
| R15 | Rate limiting (token bucket or sliding window) | R15.1 to R15.3 | R1 | U, API, L | P2, P9 | Done | `rateLimiter.js`, `redisWindowStore.js` | `rateLimit.test.js`, `windowStore.test.js` |
| R16 | Unit, integration, concurrency, load, E2E (Jest, Playwright) tests | R16.1 to R16.6 | all | all | P0 to P9 | In Progress | `backend/jest.config.js`, `frontend/jest.config.js`, `frontend/tests/setup.js`, `e2e/playwright.config.js` | `backend/tests/{unit,integration,api,load}/`, `frontend/src/**/*.test.{js,jsx}`, `e2e/tests/` |
| R17 | Graph representation of the work with Graphify (BR-34) | R17.1 to R17.2 | none | M | P9 | In Progress | `docs/graph/` | none (M) |
| R18 | Modify search, previous / next day, recent searches as suggestions | R18.1 to R18.4 | R2 | U, API, E2E | P3 | Done | `trainInfo.service.js`, `recentSearch.service.js`, `features/search/` | `travel.test.js`, `recentSearch.test.js`, `SearchForm.test.jsx`, `SearchPage.test.jsx`, `search.spec.js` |
| R19 | Verify whether a ticket is real (all roles) | R19.1 to R19.3 | R1, R5 | U, API, E2E | P6 | Done | `lib/pnr.js`, `ticket.service.js`, `frontend/src/features/ticket/` | `pnr.test.js`, `ticket.test.js`, `ticket.test.jsx`, `ticket.spec.js` |
| R20 | Train information: timing and route | R20.1 to R20.2 | R2 | U, API, E2E | P3 | Done | `trainInfo.service.js`, `features/trains/` | `travel.test.js`, `trains.test.jsx`, `search.spec.js` |
| R21 | Profile, change password, purchase history, cancel upcoming | R21.1 to R21.4 | R1, R5, R22 | API, E2E | P2, P6, P7 | Done | `profile.service.js`, `frontend/src/features/profile/`, `booking.service.js`, `MyBookingsPage.jsx` | `profile.test.js`, `ProfilePage.test.jsx`, `profile.spec.js`, `ticket.test.js`, `MyBookingsPage.test.jsx`, `cancel.spec.js` |
| R22 | Refund and cancellation policy (slabs, rules, OTP, settlement) | R22.1 to R22.12 | R5, R9, R10, R21, R25 | U, I, API, C | P7 | Done | `domain/refundPolicy.js`, `refund.service.js`, `refund.repository.js`, `adapters/refund/`, `CancelPage.jsx`, `tripCancellation.service.js`, `TripsPage.jsx`, `counterRefund.service.js`, `RefundPage.jsx` | `refundPolicy.test.js`, `cancellation.test.js`, `CancelPage.test.jsx`, `cancel.spec.js`, `tripCancellation.test.js`, `TripsPage.test.jsx`, `tripCancel.spec.js`, `counter.test.js`, `counter.test.jsx` |
| R23 | SOLID principles and valid design patterns | R23.1 to R23.2 | all | M (review) | all | In Progress | `docs/ARCHITECTURE.md`, `backend/src/repositories/` | none |
| R24 | Coach composition per train (BR-42 default counts, berths night only) | R24.1 to R24.3 | R6, R27 | U, I | P1 | Done | `domain/coachComposition.js`, `config/business.js` | `coachComposition.test.js`, `tripGeneration.test.js` |
| R25 | Extra coach on special occasions with 20% / 30% surcharge | R25.1 to R25.3 | R2, R9, R24 | U, I, API | P8 | Done | `domain/extraCoaches.js`, `extraCoach.service.js`, `extraCoach.repository.js`, `organizer.routes.js`, `ExtraCoachesPage.jsx` | `extraCoaches.test.js` (unit and API), `fare.test.js`, `ExtraCoachesPage.test.jsx`, `extraCoaches.spec.js` |
| R26 | Seat colours: orange booked, green in progress, white available, dark selected | R26.1 | R3, R13 | U, E2E | P4 | Done | `SeatGrid.jsx` | `SeatPage.test.jsx`, `booking.spec.js` |
| R27 | Seat layouts for 8 categories (rows, columns, totals) | R27.1 to R27.8 | none | U | P1 | Done | `domain/seatLayouts.js` | `seatLayouts.test.js` |
| R28 | Engineering: layers, patterns, SOLID, unit tests, coverage, CI, CD | R28.1 to R28.6 | all | U, M | P0, P9 | In Progress | `backend/src/`, `frontend/src/`, `eslint.config.js` and `.prettierrc.json` in both, `.gitattributes`, `.github/workflows/ci.yml` | `backend/tests/api/health.test.js` |
| R29 | Repository: public repo, branching, Conventional Commits, README, ARCHITECTURE | R29.1 to R29.5 | R28 | M | P0, P9 | In Progress | `README.md`, `CLAUDE.md`, `.github/workflows/ci.yml` | none |
| R30 | Tools and technologies list | R30.1 | none | M | P0 | In Progress | `backend/package.json`, `frontend/package.json` | none |

---

## 2. Detailed requirements

Each section lists sub-requirements, acceptance criteria, test types and status, then the frontend (FE), backend (BE) and database (DB) implications.

### R1. Users, verification, login and role-based access control

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R1.1 | Register with unique email, NID and phone | Registration with a new email + NID + phone + password returns 201 and creates one user with role `USER`. A second registration that reuses any one of email, NID or phone returns 409 and creates no row. Invalid formats (BR-03: phone `^01[3-9]\d{8}$`, NID 10/13/17 digits, password at least 8 characters) return 400 with the bad field named. **Confirmed by Sakib (2026-12-14):** built and tested (`auth.service.js`). Registration also asks for the name, because a ticket shows it (BR-14). | U, API, I | Done |
| R1.2 | Uniqueness enforced by the database | The DB has unique constraints on email, NID and phone. Two simultaneous registrations with the same NID: exactly one succeeds, the other gets 409. **Confirmed by Sakib (2026-12-14):** built and tested with two registrations at the same moment. | I, C | Done |
| R1.3 | Account verification (email OTP/link or mobile OTP) | A new account is `UNVERIFIED`. After a correct email OTP/link it becomes `VERIFIED` (BR-01; SMS OTP is simulated). A wrong or expired OTP is rejected. An unverified user can log in and search but cannot book (BR-02). **Confirmed by Sakib (2026-12-14):** built in P2 subtask 2: 6-digit email code (10 minutes, 5 wrong tries), new code on request, `requireVerified` (used by booking in P4). **Change (Sakib, 2026-12-16):** no real email is sent, so the code is in a pop-up after the registration and on the page `/email`. Code: `verification.service.js`, `CodeDialog.jsx`. Tests: `verification.test.js`, `rateLimit.test.js`. | U, API | Done |
| R1.4 | Login with mobile number + password | Correct phone + password returns a 15-minute access JWT and a refresh token in an httpOnly cookie (BR-04). A wrong password returns 401 with a generic message that does not say which field was wrong. The password is stored only as a bcrypt hash. **Confirmed by Sakib (2026-12-14):** built and tested (`auth.service.js`). **Note (2026-12-14):** also 10 wrong logins per 15 minutes per phone number, and the same answer time for unknown phones (`attacks.test.js`). **Note (2026-12-15):** a logout ends the access tokens of this login at once, in all tabs (`auth.test.js`, `tabs.spec.js`). | U, API | Done |
| R1.5 | Built-in admin | One admin account exists after seeding, created from environment variables (never hard-coded). The seed is idempotent (running it twice still gives one admin). **Confirmed by Sakib (2026-12-14):** built and tested (`seedAdmin.service.js`). **Note (2026-12-15):** the database refuses a second admin (`userRules.test.js`). | I | Done |
| R1.6 | Admin assigns roles | Only ADMIN can change a user's role to ORGANIZER, COUNTER_STAFF or TTE (or back to USER). Any other role gets 403. A user must exist (registered) before promotion. A user has exactly one role; every role can also do normal USER actions (BR-05). **Note (2026-12-14):** the API is built in P2 subtask 3: the admin's own role is fixed, there is no second admin, and a staff role needs a verified email. Code: `admin.service.js`. Tests: `admin.test.js`. **Note (2026-12-15):** the admin page is built (`AdminPage.jsx`, `AdminPage.test.jsx`, `profile.spec.js`). **Confirmed by Sakib (2026-12-14)** with the merge of P2. | API | Done |
| R1.7 | Route protection with middleware | Every protected API route checks the JWT (401 if missing, invalid or expired) and the role (403 if wrong). FE routes for admin, organizer, staff and TTE dashboards redirect unauthorized users and never render their content. **Note (2026-12-14):** the API checks are built and tested (`auth.js`, `requireRole.js`). **Note (2026-12-14):** a token of a deleted user, or from before a password change, gets 401 (`attacks.test.js`). **Note (2026-12-15):** the React guards are built (`guards.jsx`, `auth.test.jsx`, `account.spec.js`). **Note (2026-12-15):** the admin page is protected too. **Confirmed by Sakib (2026-12-14)** with the merge of P2. | API, E2E | Done |
| R1.8 | Counter portal: access | Only COUNTER_STAFF can open the counter portal and its APIs (BR-05: one role per user). **Note (2026-12-14):** the check `requireRole('COUNTER_STAFF')` exists and is tested. The portal and its API come in P8. **Note (2026-12-16, P8 part 3):** built and tested (`counter.routes.js`, `counter.test.js`, `features/counter/`, `counter.spec.js`). **Confirmed by Sakib on 2026-12-16.** | API, E2E | Done |
| R1.9 | Counter portal: issue ticket to walk-in customer | Staff enters customer name, phone and NID, selects trip and seats, and a confirmed ticket is issued with channel `COUNTER`. Payment is recorded as cash with no gateway; no customer account is needed; the 4-per-day limit (BR-08) is applied per customer NID and is shared with that NID's online tickets (BR-06, U10 answered). Standing tickets sold at the counter cost 50% of the SHOVAN seat fare (BR-23). **Note (2026-12-16, P8 part 3):** built and tested for seats, without the 20 taka service charge (`counter.service.js`, `seatSale.service.js`). The part for seats was confirmed by Sakib on 2026-12-16. Standing tickets follow in part 4. **Note (2026-12-16, P8 part 4):** standing tickets are built and tested too (`standing.test.js`). Confirmed by Sakib on 2026-12-16. | I, API, E2E, C | Done |
| R1.10 | TTE portal: real-time seat availability | TTE sees the live seat status of a running trip, per coach and per segment. **Note (2026-12-17, P8 part 5):** built and tested: who sits on every seat, and what is free from the next stop on (`tte.service.js`, `CoachSeats.jsx`). **Change (Sakib, 2026-12-16): the timetable moves the train, no button.** The list has all trains that run now, with current and next stop, and updates by itself. **Confirmed by Sakib (2026-12-16).** | API, E2E | Done |
| R1.11 | TTE portal: verify passenger details | TTE can look up a ticket and see passenger name, seat, segment and status, with NID and phone masked (BR-26). **Note (2026-12-17, P8 part 5):** built and tested: seat by seat, and a search by PNR or NID (`tte.service.js`, `TicketSearch.jsx`). **Confirmed by Sakib (2026-12-16).** | API, E2E | Done |
| R1.12 | TTE portal: on-board ticket upgrades | TTE can move a standing passenger to a vacant seat on board (BR-07: standing → seat only; class upgrades out of scope). The upgrade is free; the passenger pays nothing extra (BR-22, U3). **Change (Sakib, 2026-12-15): see "Standing tickets" in section 4 of BUSINESS_RULES.md. The upgrade costs 50 taka, only while the train is running.** **Note (2026-12-17, P8 part 5):** built and tested: the TTE finds the passenger by NID or PNR, chooses a free seat, and takes 50 taka in cash. The passenger gets an email and an SMS (`seatUpgrade.service.js`, `upgrade.test.js`, `tte.spec.js`). **Confirmed by Sakib (2026-12-16).** | I, API | Done |

- **FE:** register, verify, login pages; protected route wrapper per role; admin user-management page; counter portal; TTE portal.
- **BE:** auth routes, JWT middleware, role middleware, user service, OTP service, admin service, counter booking service (reuses booking service).
- **DB:** `User` (unique email, NID, phone; password hash; role; verified flag), `OtpCode` or verification token table with expiry, optional `RoleAssignment` audit log.

### R2. Train management and search

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R2.1 | Seed reference trains | All 225 stations and 122 trains from `data/` are loaded by an idempotent seed. Each train keeps its ordered stops with arrive/depart times and km. Times with a `+1` suffix (29 trains) are stored as next-day times. **Confirmed by Sakib (2026-12-14):** built and tested (`seedReferenceData.service.js`, `seedReferenceData.test.js`). | U, I | Done |
| R2.2 | Generate trips (train + date) | For a date range, one trip is created per train per day, except on its `offDay` (0 = Sunday ... 6 = Saturday, `null` = daily; checked: it matches `offDayNames`). 12 days of trips are always generated: today, the 10 days on sale, and one day that is not on sale yet; a daily job adds the new day (BR-13, changed 2026-12-15). **Note (2026-12-14):** built and tested: one trip per train per day, off days, 11 days with today included (`tripGeneration.service.js`, `npm run db:trips`). Still missing: the daily job, which comes in P4 (BR-37). **Note (2026-12-15, P4):** built: 12 days, and a job every night and at every server start (`jobs/index.js`, `tripGeneration.test.js`, `jobs.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, I | Done |
| R2.3 | Organizer schedules a new train | ORGANIZER can create a holiday train: copy the route of a normal train, take out stations (at least 2 stay), choose the start time, the coaches of each class (1 to 21) and a period (at most 30 days). Invalid input returns 400. The system gives a number from 901 to 999. Days without passengers can be removed. Seeded templates create daily trips automatically (BR-10, changed by Sakib on 2026-12-16). **Note (2026-12-16, P8 part 2):** built and tested (`holidayTrain.service.js`, `HolidayTrainsPage.jsx`, `holidayTrains.test.js`, `holidayTrain.spec.js`). **Confirmed by Sakib on 2026-12-16.** | U, API, E2E | Done |
| R2.4 | Coach category maps its seat layout automatically | Adding a coach of category X creates exactly the seat set defined for X in R27 (for example SHOVAN = 56 seats). Every generated trip gets the default coach counts of BR-42 (night trains 21 coaches / 1,021 seats; day trains 19 coaches / 981 seats). **Confirmed by Sakib (2026-12-14):** built and tested: the seat set per class (`seatLayouts.js`) and the coaches of every trip (`coachComposition.js`). | U, I | Done |
| R2.5 | Fares calculated automatically | For any stop pair and class, the fare shown equals the R9 formula. **Note (2026-12-15):** the search uses the fare calculator (`tripSearch.service.js`, `travel.test.js`). The page shows them (`SearchPage.test.jsx`, `search.spec.js`). **Confirmed by Sakib (2026-12-15).** | U, I | Done |
| R2.6 | Search by from, to, class and date | Searching A → B on date D returns every trip on D whose stops include A before B, with available seat count per class for that segment. Trains where B comes before A are not returned. **Note (2026-12-15):** the API is built: `GET /api/trips` (`travel.test.js`). Seats are the full number or the quota until bookings exist (P4). The page is built (`SearchPage.test.jsx`, `search.spec.js`). **Note (2026-12-15, P4):** the free seats now fall with every booking (`seatAvailability.service.js`, `seatMap.test.js`). The search needs a login. **Note (2026-12-17, P9 part 2):** the load test passes (`tests/load/`, `docs/qa/P9-load-and-security-report.md`). **Confirmed by Sakib on 2026-12-17.** | U, I, API, L | Done |
| R2.7 | Intermediate route matching | Example from the document: a Chattogram → Dhaka train passing Feni and Laksam appears in a Feni → Laksam search, with the segment fare and segment availability. Quota rules (R7) still apply. **Note (2026-12-15):** the API is built and tested with Feni → Laksam (`travel.test.js`). **Note (2026-12-15):** the page is tested in a real browser with Feni → Laksam (`search.spec.js`). **Note (2026-12-15, P4):** free seats are counted for the own part of the route (`seatMap.test.js`). **Confirmed by Sakib on 2026-12-15.** | I, API, E2E | Done |
| R2.8 | "Date-time" in search | Search by date returns trips departing from the boarding station on that date (Asia/Dhaka time). Search is by date only; results are sorted by departure time (BR-12). **Note (2026-12-15):** the API is built: the date counts at the boarding station (`travel.test.js`). **Confirmed by Sakib (2026-12-15).** | U, API | Done |

- **FE:** search form (from, to, class, date), results list, organizer train-creation form.
- **BE:** trip generator, search service (segment matching), organizer train service.
- **DB:** `Station`, `Train`, `TrainStop` (order, arrive, depart, dayOffset, km), `Trip` (train + date, status), `Coach` (trip, class, coach code, isExtra); no `Seat` table (AD-05). Indexes for search by station and date.

### R3. Seat selection with temporary hold

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R3.1 | Select seats on the seat map | A logged-in user can select only seats that are free for every segment of their journey. **Note (2026-12-15):** the seat layout can already be seen on the results page, only to look at (`SeatLayout.jsx`). Choosing seats comes in P4. **Note (2026-12-15, P4 part 2):** built: `SeatPage.jsx` (`SeatPage.test.jsx`, `booking.spec.js`). It replaces the view-only layout. **Confirmed by Sakib on 2026-12-15.** | E2E | Done |
| R3.2 | Create a hold | Holding free seats creates a `HELD` booking that ends after 8 minutes. Starting the payment adds 2 minutes to the time that is left, once (BR-09, corrected by Sakib 2026-12-15; both in config). A user can have several holds at the same time, but only for the same trip. One booking = one trip + one class (BR-25). Those seats show "in progress" (green) to other users (BR-44). **Note (2026-12-15, P4):** the API is built: `POST /api/bookings` (`booking.test.js`). The pages come in part 2. **Note (2026-12-15, P4 part 2):** the pages are built: `SeatPage.jsx`, `BookingPage.jsx`. **Confirmed by Sakib on 2026-12-15.** | U, I, API | Done |
| R3.3 | No double hold | Two users holding the same seat for overlapping segments at the same time: exactly one succeeds, the other gets 409. Guaranteed by the database (unique trip + seat + segment for active bookings, row locks) and a Redis lock (R30). **Note (2026-12-15, P4):** built: `booking.service.js`, `seatLock.js` (`bookingRaces.test.js`, with and without Redis). **Confirmed by Sakib on 2026-12-15.** | C, I | Done |
| R3.4 | Hold expiry | After `expires_at`, the hold is treated as expired at booking time AND released by a cleanup job. Tested with fake time, no real waiting. **Note (2026-12-15, P4):** built: a job every minute, and a check before every hold (`bookingRules.test.js`, `booking.test.js`). **Note (2026-12-15, P4 part 2):** a timer for each hold tells open pages (`holdTimers.test.js`, `seatUpdates.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, I | Done |
| R3.5 | Release a hold | The user can release their own hold before paying. Seats become available immediately. **Note (2026-12-15, P4):** built: `POST /api/bookings/:id/release` (`booking.test.js`). **Note (2026-12-15, P4 part 2):** the button is on the booking page (`BookingPage.test.jsx`, `booking.spec.js`). **Confirmed by Sakib on 2026-12-15.** | API | Done |

- **FE:** seat map component, hold countdown timer, "seat taken" error message.
- **BE:** hold service, Redis lock helper (own `SET NX PX` lock, BR-31), expiry cleanup job with node-cron (BR-37).
- **DB:** `Booking`, `BookingSeat`, `SeatSegmentReservation` (trip, seat, segment index, booking) with a unique constraint for active rows; `expires_at` column.

### R4. Maximum 4 tickets per user

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R4.1 | Limit per user per day | A user cannot have more than 4 tickets per day across all trains (BR-08). Example: with 3 tickets on train 701 and 1 on train 702 for the same day, any further seat on any train for that day is rejected with 409 and a clear message. "Day" = the purchase date (the Asia/Dhaka calendar day when the seats are held/bought), not the journey date (U1 answered). Example: buying 4 tickets on 1 May for 5 May uses up 1 May's limit; more tickets can be bought on 2 May. Across midnight, the day of the first hold counts: held 23:58 on 1 May and paid 00:03 on 2 May counts for 1 May (U11 answered). **Note (2026-12-15, P4):** built for online tickets (`booking.test.js`). Counter tickets follow in P8. **Note (2026-12-16, P8 part 3):** counter tickets count too, in the same row for each NID and day (`counter.test.js`). Confirmed by Sakib on 2026-12-16. **Note (2026-12-16, P8 part 4):** standing tickets are built and tested too (`standing.test.js`). Confirmed by Sakib on 2026-12-16. | U, API | Done |
| R4.2 | Limit under concurrency | Two parallel requests (3 seats + 2 seats) from the same user for the same day, on different trains: HELD + PENDING_PAYMENT + CONFIRMED + standing never exceeds 4. **Note (2026-12-15, P4):** built (`bookingRaces.test.js`, `bookingRules.test.js`). Standing tickets follow. **Note (2026-12-16, P8 part 4):** standing tickets are built and tested too (`standing.test.js`). Confirmed by Sakib on 2026-12-16. | C | Done |
| R4.3 | What counts | `HELD`, `PENDING_PAYMENT` and `CONFIRMED` tickets count; `EXPIRED` and `CANCELLED` do not; standing tickets count (BR-08). The limit is tracked per NID and shared between counter and online tickets: one person can buy at most 4 tickets per day in total, from the counter or online (U10 answered). **Note (2026-12-15, P4):** built for the booking states (`bookingRules.test.js`). Standing and counter tickets follow. **Note (2026-12-16, P8 part 3):** counter tickets count, with 13 or 17 digits of the NID. Standing tickets follow in part 4. Confirmed by Sakib on 2026-12-16. **Note (2026-12-16, P8 part 4):** standing tickets are built and tested too (`standing.test.js`). Confirmed by Sakib on 2026-12-16. | U | Done |

- **FE:** disable seat selection after the limit; show remaining allowance.
- **BE:** limit check inside the same transaction as the hold.
- **DB:** count of a user's active tickets for the day (all trains), checked under a lock in the hold transaction.

### R5. Booking lifecycle

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R5.1 | States | A booking has exactly one state from: `HELD`, `PENDING_PAYMENT`, `CONFIRMED`, `EXPIRED`, `CANCELLED` Refund progress is tracked in a separate `Refund` table, not as booking states (BR-11). **Note (2026-12-15, P4):** built: `bookingStateMachine.js` (`bookingStateMachine.test.js`). **Confirmed by Sakib on 2026-12-15.** | U | Done |
| R5.2 | Allowed transitions | Only these transitions succeed: HELD → PENDING_PAYMENT, HELD → EXPIRED, HELD → CANCELLED, PENDING_PAYMENT → CONFIRMED, PENDING_PAYMENT → HELD (gateway fail or cancel while hold time remains, BR-15), PENDING_PAYMENT → EXPIRED, PENDING_PAYMENT → CANCELLED, EXPIRED → CONFIRMED (BR-15 late payment success, only if the seats are still free; otherwise the booking is marked for an automatic full refund), CONFIRMED → CANCELLED (via R22, railway cancellation, or BR-15 late-payment conflict). Fixed 2026-12-11 to match BR-15 (ARCHITECTURE.md O-5, approved by Sakib). Every other transition throws an error and changes nothing. **Note (2026-12-15, P4):** all 25 changes are tested (`bookingStateMachine.test.js`). EXPIRED → CONFIRMED is allowed in the table, but works only from P5. **Note (2026-12-15, P5 part 1):** EXPIRED → CONFIRMED works now, with all guards (`payment.test.js`). **Confirmed by Sakib on 2026-12-15.** | U | Done |
| R5.3 | Seats follow the state | EXPIRED and CANCELLED bookings free their seat-segments. CONFIRMED keeps them. **Note (2026-12-15, P4):** built: `bookingLifecycle.service.js` (`bookingRules.test.js`). **Confirmed by Sakib on 2026-12-15.** | I | Done |
| R5.4 | Transitions are atomic | A state change and its seat changes happen in one DB transaction. A failure in the middle leaves no half-changed data. **Note (2026-12-15, P4):** built, tested with a simulated failure in the last step (`bookingRules.test.js`). **Confirmed by Sakib on 2026-12-15.** | I | Done |
| R5.5 | Race between expiry and payment | If payment success and hold expiry arrive at the same time, the result is consistent A late success confirms the booking if the seats are still free, otherwise the booking is marked for an automatic full refund (BR-15). **Note (2026-12-15, P5 part 1):** built: 5 rounds with the end, the money and another user at the same moment (`payment.test.js`). **Confirmed by Sakib on 2026-12-15.** | C | Done |

- **FE:** status badges in purchase history.
- **BE:** booking state machine (State pattern candidate, see architecture skill).
- **DB:** `status` enum on `Booking`, timestamps per transition, optional `BookingEvent` history table.

### R6. Seat categories

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R6.1 | 8 categories exist | The system knows exactly AC_B, AC_S, SNIGDHA (AC) and F_BERTH, F_CHAIR, F_SEAT, S_CHAIR, SHOVAN (Non-AC), each with a display name and AC flag. **Confirmed by Sakib (2026-12-14):** built and tested (`coachClasses.js`). | U | Done |
| R6.2 | Berths only on night trains | AC_B and F_BERTH coaches can only be attached to trips of night trains. Trying to add one to a day train returns 400. Night train = has a next-day (`+1`) time OR departs its origin between 20:00 and 05:00; computed flag that the organizer can override (BR-16). **Note (2026-12-14):** generated trips follow this rule (tested). **Note (2026-12-16, P8 part 1):** a berth coach for a day train now gets 400 (`extraCoaches.test.js`). **Confirmed by Sakib on 2026-12-16.** | U, I | Done |
| R6.3 | Category descriptions | Each category shows its description (from the document) in the UI. **Phase (Sakib, 2026-12-14):** P3, with the search page. **Note (2026-12-15):** the descriptions are in `coachClasses.js` and `GET /api/coach-classes`. The form shows the description of the chosen class (`ClassField.jsx`, `SearchForm.test.jsx`). **Confirmed by Sakib (2026-12-15).** | E2E | Done |

- **FE:** class picker, class labels.
- **BE:** coach-class config.
- **DB:** `CoachClass` table or enum + config (rate, AC flag, berth flag, layout id).

### R7. Seat allocation and quota rules

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R7.1 | Sales open 10 days before departure | A trip cannot be booked earlier than 10 days before departure. Opening moment = 00:00 of the journey day at the boarding station − 10 days (BR-17, changed by Sakib on 2026-12-15; before, it was the departure time). **Note (2026-12-15):** the sales times are built (`salesWindow.js`, `salesWindow.test.js`). Online sales end 30 minutes before the boarding time. Booking uses them in P4. **Note (2026-12-15, P4):** bookings are refused before the sale opens and after it closes (`booking.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, API | Done |
| R7.2 | Destination-locked quotas during the advance window | Between opening and the open-pool moment, seats are split into station quotas, and only journeys that end at the train's final destination can be booked. **Note (2026-12-15):** the search shows the seats of the boarding station (`travel.test.js`). P4 enforces it. **Note (2026-12-15, P4):** bookings use the quota of the station (`booking.test.js`, `seatMap.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, I, API | Done |
| R7.3 | Distance-weighted quota sizes | Quota size per boarding station is proportional to its distance to the terminal station. Farther stations get more seats (Chattogram → Dhaka gets the most). Per class, share proportional to distance-to-terminal, floor rounding, remainder to the origin station; quotas are seat counts (BR-18). Quota sizes always add up to the sellable seats. **Note (2026-12-15):** built and tested for all 122 trains (`quota.js`, `quota.test.js`). **Confirmed by Sakib (2026-12-15).** | U | Done |
| R7.4 | Route cutoff | Only boarding stations within the first X% of route distance get a quota (65% of route distance, stored in config, BR-19). Stations beyond it get none during the advance window. **Note (2026-12-15):** built and tested (`quota.js`, `quota.test.js`). **Confirmed by Sakib (2026-12-15).** | U | Done |
| R7.5 | Sub-segments locked in the advance window | During the advance window, a booking for an intermediate pair (for example Feni → Laksam) is rejected with a clear message. **Note (2026-12-15):** the search shows 0 free seats for these journeys. P4 refuses the booking. **Note (2026-12-15, P4):** bookings are refused with a clear message (`booking.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, API | Done |
| R7.6 | Open pool at 48 hours | Exactly 48 hours before the departure time at the train's origin (BR-17), all unsold quota seats merge into one general pool. **Note (2026-12-15):** the moment is built and tested to the millisecond (`salesWindow.test.js`). P4 uses it for bookings. **Note (2026-12-15, P4):** bookings use it (`booking.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, I | Done |
| R7.7 | Sub-segments unlocked | After the open-pool moment, any valid A → B pair can be booked from the remaining seats. **Note (2026-12-15):** the search shows all seats after this moment (`travel.test.js`). Booking comes in P4. **Note (2026-12-15, P4):** bookings use it (`booking.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, API | Done |
| R7.8 | Quota is safe under concurrency | Two users buying the last seat of the same station quota: exactly one succeeds. **Note (2026-12-15, P4):** built (`bookingRaces.test.js`). **Confirmed by Sakib on 2026-12-15.** | C | Done |

- **FE:** messages that explain "not yet on sale", "only full-route tickets until X", quota availability per station.
- **BE:** quota calculator (pure function), booking-window policy service. Uses a fixed fake clock in tests.
- **DB:** per-trip quota allocation table (trip, coach or class, boarding station, seat count or seat list) (counts, not fixed seats, BR-18).

### R8. Dynamic segment reuse and live standing upgrades

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R8.1 | Availability per segment | A segment is the leg between two consecutive stops. A booking from stop i to stop j occupies segments i to j-1 only. **Note (2026-12-15, P4):** built: `journey.js` (`journey.test.js`). **Confirmed by Sakib on 2026-12-15.** | U | Done |
| R8.2 | Seat recycling | After Chattogram → Laksam is booked on seat S, seat S is still bookable for Laksam → Dhaka (only after the 48-hour open pool, BR-20). **Note (2026-12-15, P4):** built (`booking.test.js`, `seatMap.test.js`). **Confirmed by Sakib on 2026-12-15.** | I, API | Done |
| R8.3 | No overlap | Two bookings on the same seat whose segments overlap by at least one segment can never both be active. Enforced by the database. **Note (2026-12-15, P4):** built: primary key of `SeatReservation` (`bookingRules.test.js`, `bookingRaces.test.js`). **Confirmed by Sakib on 2026-12-15.** | I, C | Done |
| R8.4 | Standing tickets when seats are exhausted | Standing tickets can be issued only when SHOVAN seats are sold out for the passenger's segment (BR-21) and only within the R12 limits. A standing ticket costs 50% of the SHOVAN seat fare (BR-23) and counts toward the 4-per-day limit (BR-08). **Change (Sakib, 2026-12-15): see "Standing tickets" in section 4 of BUSINESS_RULES.md. They are also sold while seats are free, but only from 1 day before the journey, one for each person.** **Note (2026-12-16, P8 part 4):** built and tested, with the rules of 2026-12-15 and 2026-12-16 (`seatSale.service.js`, `domain/standing.js`, `StandingPage.jsx`, `standing.test.js`, `standing.spec.js`). Confirmed by Sakib on 2026-12-16. | U, I | Done |
| R8.5 | Detect a vacancy during the journey | While a trip is "running" (simulated, CLAUDE.md section 10), when a seat has no booking for the upcoming segment(s), the system finds it. **Note (2026-12-17, P8 part 5):** built and tested: the timetable says where the train is, and the system finds the seats that are free from the next stop on (`domain/trainPosition.js`, `upgrade.repository.js`). **Change (Sakib, 2026-12-16): the timetable moves the train, no button.** **Confirmed by Sakib (2026-12-16).** | U, I | Done |
| R8.6 | Offer the upgrade to standing passengers | Standing ticket holders on that trip receive a notification offering the seat. The offer goes to all standing passengers at once by in-app notification + simulated SMS, is valid 5 minutes, and the first to accept wins (BR-22). Two standing passengers accepting the same seat: exactly one wins. The upgrade is free: no extra payment (BR-22, U3). **Change (Sakib, 2026-12-15): see "Standing tickets" in section 4 of BUSINESS_RULES.md. The upgrade costs 50 taka, only while the train is running.** **Change (Sakib, 2026-12-16):** no 5-minute offer. The first click holds the seat for 5 minutes to pay. **Note (2026-12-17, P8 part 5):** **Change (Sakib, 2026-12-16):** once for each journey, an email and an SMS say that a seat is free from the next stop on. Another email and SMS come after the change. Built and tested: message once for each journey (`seatNotice.service.js`), page, online payment, two people and one seat (`upgrade.test.js`, `UpgradePage.test.jsx`, `tte.spec.js`). **Confirmed by Sakib (2026-12-16).** | I, C, E2E | Done |

- **FE:** upgrade offer screen or notification list, TTE view of vacancies.
- **BE:** segment math helper, vacancy detector, notification service (simulated SMS adapter).
- **DB:** segment-level reservation rows (shared with R3), standing ticket rows, upgrade offers table.

### R9. Coach classes and dynamic fare calculation

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R9.1 | Rate per class | Rates per km are exactly (BR-23): AC_B 5.75, AC_S 3.85, SNIGDHA 3.20, F_BERTH 3.35, F_SEAT 2.25, F_CHAIR 2.05, S_CHAIR 1.65, SHOVAN 1.35 BDT. A unit test checks each value. No other rates exist. Rates live in config, not scattered in code. **Note (2026-12-15):** built and tested (`config/business.js`, `fare.test.js`). **Confirmed by Sakib (2026-12-15).** | U | Done |
| R9.2 | Minimum billable distance | `billable = max(actual km, 0.60 × total route km)`. Example from the document: route 300 km, trip 15 km → billable 180 km. "Total route" = the train's full route, origin → terminal (BR-24). Data example: train 701 is 260 km, so the floor is 156 km. The floor applies to all ticket types. **Note (2026-12-15):** built and tested (`fare.js`, `fare.test.js`). **Confirmed by Sakib (2026-12-15).** | U | Done |
| R9.3 | Total fare | Order (BR-24): billable km × class rate → + extra-coach surcharge (BR-43) → + BDT 20 service charge → rounded up to whole taka. Example: train 701 CGP → DAC SHOVAN = 260 × 1.35 = 351 + 20 = **371 BDT**. Rounding up to whole taka happens on the fare before the service charge is added (BR-24, U2 answered). **Note (2026-12-15):** built and tested for every journey of every train (`fare.test.js`). **Note (2026-12-16, P8 part 1):** the XTRA surcharge is built and tested for all 8 classes. **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R9.4 | Money as integers | All amounts are stored and computed as integers (paisa or whole taka), never floats. **Note (2026-12-15):** built and tested: paisa, no decimals (`fare.js`). **Confirmed by Sakib (2026-12-15).** | U | Done |
| R9.5 | Fare shown = fare charged | The fare in search results, the seat map and the payment request are the same number. **Note (2026-12-15, P4):** search, seat map and booking use the same function (`booking.test.js`, `seatMap.test.js`). The payment follows in P5. **Note (2026-12-15, P4 part 2):** compared in a real browser (`booking.spec.js`). **Note (2026-12-15, P5 part 1):** the payment takes the saved price of the booking (`payment.test.js`, `payment.spec.js`). **Confirmed by Sakib on 2026-12-15.** | I, E2E | Done |
| R9.6 | Standing ticket price | A standing ticket costs exactly 50% of the SHOVAN seat fare for the same journey (BR-23), in search, online booking, counter sales and tests. The 50% is taken **before the service charge**: standing = round up(50% × SHOVAN seat fare after floor and any extra-coach surcharge) + BDT 20 (U2 answered). Example: train 701 CGP → DAC SHOVAN seat base 351 → 175.5 → 176 + 20 = **196 BDT**. **Note (2026-12-15):** the calculation is built and tested (`fare.test.js`). Standing tickets are sold in P8. **Change (Sakib, 2026-12-15): see "Standing tickets" in section 4 of BUSINESS_RULES.md. The new price is 50%, at least 60 and at most 120 taka, + 20 taka service charge. The code still has the old price, and changes in P8.** **Note (2026-12-16, P8 part 4):** the new price is built and tested: 60 to 120 taka, and + 20 only online (`fare.js`, `fare.test.js`). Confirmed by Sakib on 2026-12-16. | U, I | Done |

- **FE:** fare breakdown display.
- **BE:** fare calculator (Strategy pattern candidate per class).
- **DB:** class rate config, fare snapshot saved on each booking (so later rate changes do not change old tickets).

### R10. Payment and concurrency (SSLCommerz)

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R10.1 | Start payment | From a HELD booking, the backend creates an SSLCommerz **sandbox** session and the booking moves to PENDING_PAYMENT. **Note (2026-12-15, P5 part 1):** built with our own test page (`payment.service.js`, `testGateway.js`). SSLCommerz follows in part 2. **Decided by Sakib (2026-12-15):** SSLCommerz and shurjoPay, the user chooses. **Note (2026-12-15, P5 part 2):** both are built (`paymentCompanies.test.js`). shurjoPay was tried with its real sandbox. SSLCommerz only with a fake server, because its sandbox was down. A company that does not answer is paused for 2 minutes (BR-50). Sakib has paid with shurjoPay (2026-12-15). Waits for one payment with the sandbox of SSLCommerz. **Note (2026-12-17, P9 part 5):** one more try on the live website is planned. Without an answer, it stays open as a known limitation (README). | I, API | In Progress |
| R10.2 | Timed hold during payment | Seats stay reserved only until the hold/payment deadline. Starting the payment adds 2 minutes to the time that is left, once (BR-09, corrected by Sakib 2026-12-15: before, it was 10 new minutes). A second start after a failed payment gives no new time. **Note (2026-12-15, P4 part 2):** the countdown is built (`BookingPage.test.jsx`). The payment itself is P5: its page closes 1 minute before the end. **Decided by Sakib (2026-12-15, P5):** a second try gives no new time and cannot start in the last minute. After an unpaid hold, the user waits 5, 10, 20, then always 30 minutes for this trip (BUSINESS_RULES, "Payment"). **Note (2026-12-15, P5 part 1):** built, with the waiting time (`holdWait.test.js`, `payment.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, I | Done |
| R10.3 | Idempotency keys | Repeating the same "start payment" or "confirm" request with the same idempotency key returns the same result and never creates a second charge or second booking. **Decided by Sakib (2026-12-15, P5):** one successful payment per booking, guarded by the database. A second one gets a full refund. **Note (2026-12-15, P5 part 1):** built: 10 requests at once start one payment, 10 confirmations confirm once (`payment.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, API, C | Done |
| R10.4 | Webhook (IPN) | A valid gateway notification for a successful payment confirms the booking exactly once. The backend always re-validates the payment with the gateway's validation API before confirming. Fake or replayed notifications are rejected. **Decided by Sakib (2026-12-15, P5):** a message is only a reason to ask the payment service. Part 1 uses our own test page, and the server refuses it in production. Part 2 adds SSLCommerz. **Note (2026-12-15, P5 part 1):** the checks are built (number, amount, currency, repeated and false messages). The address for the messages of SSLCommerz follows in part 2. **Note (2026-12-15, P5 part 2):** built (`payment.routes.js`, `paymentCompanies.test.js`). A risky payment gets no ticket and a full refund. A real message can only be tried online (P9), because a company cannot reach `localhost`. shurjoPay documents no message. Waits for one payment with the sandbox of SSLCommerz. **Note (2026-12-17, P9 part 5):** waits for the same try as R10.1. | I, API | In Progress |
| R10.5 | Polling fallback | If no webhook arrives, a polling job checks the payment status and applies the same confirm / cancel / expire logic. **Decided by Sakib (2026-12-15, P5):** every minute, for at most 24 hours. **Note (2026-12-15, P5 part 1):** built (`jobs/index.js`, `payment.test.js`). **Confirmed by Sakib on 2026-12-15.** | I | Done |
| R10.6 | Auto-release expired holds | Unpaid bookings past their deadline become EXPIRED and their seats are freed. **Note (2026-12-15):** built in P4 (R3.4): `bookingRules.test.js`, `holdTimers.test.js`. The payment messages that come too late follow in P5. **Note (2026-12-15, P5 part 1):** late messages are built (`payment.test.js`). **Confirmed by Sakib on 2026-12-15.** | U, I | Done |
| R10.7 | Gateway outcomes | Success → CONFIRMED; fail or cancel → back to HELD while the hold time remains (BR-15); timeout → EXPIRED. Each is shown clearly to the user. **Decided by Sakib (2026-12-15, P5):** refunds are saved and shown in P5, the payout comes in P7. **Note (2026-12-15, P5 part 1):** built, also in a real browser (`payment.spec.js`). **Confirmed by Sakib on 2026-12-15.** | API, E2E | Done |

- **FE:** redirect to gateway, success / fail / cancel return pages, "checking payment" state.
- **BE:** payment adapter (Adapter pattern candidate), webhook route, polling job, idempotency middleware.
- **DB:** `Payment` (booking, amount, gateway transaction id unique, status, raw response), `IdempotencyKey` table (or Redis with TTL).

### R11. Email notifications

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R11.1 | Purchase confirmation email | When a booking becomes CONFIRMED, one email with ticket details is sent to the user's email. Email failure does not undo the booking; it is retried or logged. **Note (2026-12-15, P6 part 1):** built: the email is saved with the booking, a job sends it every minute, with 5 more tries (`emailOutbox.service.js`, `ticket.test.js`). **Confirmed by Sakib on 2026-12-15.** **Extra (2026-12-16):** the page `/email` shows each user their own emails from the last 3 days (`emailSender.js`, `EmailPage.jsx`, `emails.test.js`). Confirmed by Sakib on 2026-12-16, with one change: the page shows only emails that were really sent. | U, I | Done |
| R11.2 | Post-journey feedback email | Exactly 1 hour after the passenger's scheduled arrival at their own destination station, the passenger receives one email asking for rating, review and complaint (BR-27). Tested with a fake clock. **Note (2026-12-16, P6 part 2):** built: the email is saved at the payment and goes out exactly 1 hour after the arrival at the station of the passenger. Cancelled or already rated journeys get none (`bookingLifecycle.service.js`, `emailOutbox.service.js`, `feedback.test.js`). **Confirmed by Sakib on 2026-12-16.** | U, I | Done |
| R11.3 | Store feedback, ADMIN view | Ratings, reviews and complaints submitted from the email link are saved and linked to the ticket. ADMIN can view all passenger feedback; other roles cannot (403) (BR-27). **Note (2026-12-16, P6 part 2):** built: one final feedback per booking, after a login, until 30 days after the arrival; admin page with filters (`feedback.service.js`, `FeedbackPage.jsx`, `FeedbackListPage.jsx`, `feedback.test.js`, `feedback.spec.js`). Past tickets in "My bookings" also have "Rate this journey" and "Make a complaint" (`BookingRow.jsx`). **Confirmed by Sakib on 2026-12-16.** | API, E2E | Done |
| R11.4 | No duplicate emails | Each email type is sent at most once per booking. **Note (2026-12-15, P6 part 1):** built for the purchase email: unique (`bookingId`, `type`) in the database, and two servers never take the same row (`ticket.test.js`, `bookingRules.test.js`). Only when the server stops between sending and saving, the email comes again: better twice than never (AD-58). **Note (2026-12-16, P6 part 2):** the same guard works for the feedback email (`feedback.test.js`). **Confirmed by Sakib on 2026-12-16.** | U, I | Done |
| R11.5 | Public train rating | The website shows each train's overall rating and the number of submitted ratings (for example "4.3 out of 5 · 128 ratings"); "No ratings yet" when there are none. Proposed aggregation (BR-27): mean of 1–5 star ratings per train, 1 decimal. Example: 5, 4, 4, 3 → 4.0 with 4 ratings. Confirmed: 1–5 stars, rating per train, shown to users before they buy (search results and train info page) (U4 answered). Ratings are final once submitted; complaint-only feedback (no stars) is not counted; the average is shown from the first rating (U4). **Note (2026-12-16, P6 part 2):** built on the search results and the train information page (`domain/feedback.js`, `TrainRating.jsx`, `feedback.test.js`, `feedback.spec.js`). **Confirmed by Sakib on 2026-12-16.** | U, API, E2E | Done |
| R11.6 | Rating updates | After a new rating is saved, the next request for that train shows the new average and count (no stale cache, BR-30). **Note (2026-12-16, P6 part 2):** built: the rating is never cached, and no rating is lost when many come at the same moment (`feedback.test.js`). **Confirmed by Sakib on 2026-12-16.** | I, API | Done |

- **FE:** feedback form page, rating display on search results and train info pages so users see it before purchase, ADMIN feedback list.
- **BE:** email adapter (Nodemailer + Ethereal in dev, a fake sender in tests, no mail server online, every email is on the page `/email`: BR-28, changed by Sakib 2026-12-16), node-cron job to find journeys that arrived 1 hour ago (BR-37), rating aggregation service.
- **DB:** `EmailLog` (type, booking, sent_at), `Feedback` (ticket, rating, review, complaint), per-train rating sum + count or an aggregate query (BR-27).

### R12. Standing tickets (SHOVAN only)

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R12.1 | Only SHOVAN | Standing tickets can only be issued for SHOVAN coaches. Requests for other classes return 400. **Note (2026-12-16, P8 part 4):** built and tested: another class gets 400, and the database refuses it too (`standing.test.js`). Confirmed by Sakib on 2026-12-16. | U, API | Done |
| R12.2 | Max 5 per coach | At most 5 standing tickets per SHOVAN coach per segment (BR-21). The 6th is rejected. Each costs 50% of the SHOVAN seat fare (BR-23). With 6 SHOVAN coaches (BR-42), a trip has at most 30 standing tickets per segment. **Note (2026-12-16, P8 part 4):** built and tested: 5 for each coach and segment, with a CHECK (`standing.repository.js`, `standing.test.js`). The price is the one of R9.6. Confirmed by Sakib on 2026-12-16. | U, I | Done |
| R12.3 | Safe under concurrency | 10 parallel requests for standing tickets in one coach: exactly 5 succeed. **Note (2026-12-16, P8 part 4):** built and tested: of 10 requests at the same moment, exactly 5 succeed (`standing.test.js`). Confirmed by Sakib on 2026-12-16. | C | Done |

- **FE:** "standing ticket" option, 1 day before the journey (changed by Sakib, 2026-12-15).
- **BE:** standing ticket service.
- **DB:** standing ticket rows with a per-coach counter or constraint.

### R13. Real-time seat map update

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R13.1 | Live updates | When any user holds, buys, or releases a seat, other users viewing the same trip and coach see the new colour within a few seconds, using Socket.IO (BR-29). The exact delay target is set when the task is planned. **Note (2026-12-15, P4 part 2):** built: `seatUpdates.js`, `liveSeats.js`. The target is 2 seconds (`seatUpdates.test.js`, `booking.spec.js`). **Confirmed by Sakib on 2026-12-15.** | I, E2E | Done |
| R13.2 | Correct after reconnect | After a lost connection, the seat map reloads the true state from the server. **Note (2026-12-15, P4 part 2):** built (`SeatPage.test.jsx`, `booking.spec.js` with a lost connection). **Confirmed by Sakib on 2026-12-15.** | E2E | Done |
| R13.3 | Server is the source of truth | Even if a stale map lets a user click a taken seat, the hold is rejected by the server (R3.3). **Note (2026-12-15, P4 part 2):** built: the server refuses, and the page shows the pop-up (`booking.test.js`, `SeatPage.test.jsx`). **Confirmed by Sakib on 2026-12-15.** | API | Done |

- **FE:** subscription to seat updates, re-render of seat colours.
- **BE:** event publisher after each seat change (Observer pattern candidate).
- **DB:** none beyond R3.

### R14. Caching with Redis

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R14.1 | Cache read-heavy data | Station list and train info (long TTL) and search results (about 30 s TTL) are served from Redis on repeat requests. Seat maps are never cached (BR-30). **Note (2026-12-15):** built: stations and trains 1 hour, search 30 seconds (`cache.js`, `cache.test.js`, `redisCacheStore.test.js`, `travel.test.js`). **Confirmed by Sakib (2026-12-15).** | I | Done |
| R14.2 | Correct invalidation | After a booking changes availability, a cached search result never shows a seat count that allows an impossible booking (the booking itself is always checked against the DB). **Note (2026-12-15, P4):** built: free seats are never cached (`seatMap.test.js`). **Confirmed by Sakib on 2026-12-15.** | I | Done |
| R14.3 | Works without Redis cache | If Redis is down, read endpoints still work from the DB (slower). If Redis is down, bookings still work, because the DB constraint and row locks are the real protection (BR-31). **Note (2026-12-15):** built: without Redis, all answers come from the database (`cache.test.js`). Bookings come in P4. **Note (2026-12-15, P4):** bookings work without Redis (`bookingRaces.test.js`, `seatLock.test.js`). **Confirmed by Sakib on 2026-12-15.** | I | Done |

- **BE:** cache helper with TTL, key naming scheme.
- **DB:** none.

### R15. Rate limiting

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R15.1 | Algorithm | A sliding-window limiter backed by Redis (BR-32). **Confirmed by Sakib (2026-12-14):** built in P2 subtask 2. Code: `rateLimiter.js`, `redisWindowStore.js`. Tests: `windowStore.test.js` (real Redis in CI), `rateLimiter.test.js`. | U | Done |
| R15.2 | Protected endpoints | Limits (BR-32): login 20/min per IP (5 until 2026-12-16), OTP 3 per 10 min per user, hold 10/min per user, search 60/min per IP; register and payment get limits when their tasks are planned. Exceeding the limit returns 429 with a `Retry-After` header. **Note (2026-12-14):** built in P2 subtask 2 for login, register (10/hour per IP) and code emails. The hold limit comes in P4, the search limit in P3. **P9:** set Express `trust proxy` correctly for Vercel and Render, or all users share one IP address. Also since P2 subtask 4: 10 wrong logins per 15 min per phone, 5 code emails per hour per address, and limits in memory while Redis is down (`attacks.test.js`). **Note (2026-12-15):** the search limit is built (`travel.test.js`). **Note (2026-12-15, P4):** the hold limit is built (`booking.test.js`). Also 30 new access tokens per minute per IP (`rateLimit.test.js`) and 10 live connections per user (`seatUpdates.test.js`). **Note (2026-12-15, P5 part 1):** payment starts: 10 per minute per user (`payment.test.js`). **Note (2026-12-17, P9 part 1):** each visitor is counted alone behind Vercel and Render, and an invented address does not help (`clientIp.js`, `clientIp.test.js`). New limits for one IP address: 20 logins/min, 30 registrations/hour, 120 access tokens/min (Sakib, 2026-12-16). Waits for the check by Sakib, and for one test online (P9 part 4). **Note (2026-12-17, P9 part 2):** also 300/min for all requests of one logged-in user (`auth.js`, `allRoutes.test.js`). **Note (2026-12-17, P9 part 4):** `npm run live:check -- ... --limits` tries it on the live website. Done after this run. **Confirmed by Sakib on 2026-12-17.** | API | Done |
| R15.3 | Fair keys | Limits are keyed by user id when logged in, otherwise by IP. **Confirmed by Sakib (2026-12-14):** built in P2 subtask 2. Code: `rateLimit.js`. Tests: `rateLimit.test.js`. | U | Done |

### R16. Testing

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R16.1 | Unit tests (Jest) | Pure logic (fare, quota, segment math, state machine, refund slabs, hold expiry) has unit tests. **Note (2026-12-14):** unit tests exist for the night-train rule, stop times, the data checks and the test-database guard (`backend/tests/unit/`); fare, quota, segments and refunds come with their features. **Note (2026-12-17, P9 part 5):** all six topics have unit tests (`fare`, `quota`, `journey`, `bookingStateMachine`, `refundPolicy`, `holdTimers`). Waits for the full test on GitHub and the check by Sakib. | U | In Progress |
| R16.2 | Integration tests | Services are tested against a separate test database. **Note (2026-12-14):** the seed and trip generation are tested against `etrain_test` (`backend/tests/integration/`); other services come with their features. **Note (2026-12-17, P9 part 5):** 10 files in `backend/tests/integration/`. The files in `backend/tests/api/` use the test database too. Waits for the full test on GitHub and the check by Sakib. | I | In Progress |
| R16.3 | API tests (Supertest) | Every endpoint has success, validation, 401, 403, 404/409 tests (api-testing skill). **Note (2026-12-17, P9 part 5):** `allRoutes.test.js` has every address of the API. I compared its list with the routes: none is missing. Waits for the full test on GitHub and the check by Sakib. | API | In Progress |
| R16.4 | Concurrency tests | Double booking, quota, standing limit and 4-ticket limit are tested with parallel requests. Exactly one winner where required. **Note (2026-12-15, P4):** double booking, quota and the 4-ticket limit are tested (`bookingRaces.test.js`). Standing follows. **Note (2026-12-15, P5 part 1):** payment is tested too (`payment.test.js`). **Note (2026-12-17, P9 part 5):** standing tickets are tested too: 10 people at once, exactly 5 get a place (`standing.test.js`), and two people for one free seat (`upgrade.test.js`). Waits for the full test on GitHub and the check by Sakib. | C | In Progress |
| R16.5 | Load tests | Search and hold endpoints are load-tested with k6 (BR-33) and results are recorded. **Note (2026-12-17, P9 part 2):** built: `npm run test:load` in `backend/` (`tests/load/`). 30 people at the same time; results in `docs/qa/P9-load-and-security-report.md`. **Confirmed by Sakib on 2026-12-17.** | L | Done |
| R16.6 | E2E tests (Playwright) | Main flows: register → login → search → select seat → pay (sandbox) → ticket → cancel. **Note (2026-12-14):** only a sample exists (home page, not-found page); the main flows come with their features. **Note (2026-12-15):** register, email code, login and logout are tested in a real browser (`account.spec.js`). Also the profile, the admin page and two tabs (`profile.spec.js`, `tabs.spec.js`). **Note (2026-12-15, P4 part 2):** search, seat, hold and release are tested with two browsers (`booking.spec.js`). Payment, ticket and cancel follow. **Note (2026-12-15, P5 part 1):** paying is tested with our test page (`payment.spec.js`). Ticket and cancel follow. **Note (2026-12-17, P9 part 5):** pay, ticket and cancel are tested (`payment.spec.js`, `ticket.spec.js`, `cancel.spec.js`), and the pages of the staff. Waits for the full test on GitHub and the check by Sakib. | E2E | In Progress |

### R17. "Use grapify for graph representation of work"

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R17.1 | Use Graphify | The graph representation of the project/work is produced with **Graphify** (BR-34). No substitute tool (for example Mermaid) counts for this requirement. **Note (2026-12-17, P9 part 5):** built: `docs/graph/` (2,237 dots, 7,358 lines). Waits for the check by Sakib. | M | In Progress |
| R17.2 | Confirm the exact tool before installing | Before anything is installed, the confirmed source is `github.com/safishamsi/graphify` (PyPI `graphifyy`, U5 answered); installing it is still approved separately as a developer tool (CLAUDE.md section 2), and what the graph shows and where its output lives is agreed. **Note (2026-12-17, P9 part 5):** the project moved to `github.com/Graphify-Labs/graphify`. Sakib approved the tool, the content (only code) and the place (`docs/graph/`). Waits for the check by Sakib. | M | In Progress |

### R18. Search helpers

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R18.1 | Modify search | On the results page, the user can change from, to, class or date without going back, and the results refresh. **Note (2026-12-15):** built: "Change search" on the results page (`SearchPage.test.jsx`, `search.spec.js`). **Confirmed by Sakib (2026-12-15).** | E2E | Done |
| R18.2 | Previous / next day | Buttons move the search date by -1 / +1 day. Previous day is disabled for dates before today; next day is disabled beyond the sales window (R7.1). **Note (2026-12-15):** built (`SearchPage.test.jsx`, `search.spec.js`). **Confirmed by Sakib (2026-12-15).** | U, E2E | Done |
| R18.3 | Recent searches | The last 5 searches of the user are saved in the database and offered as suggestions in the search form. **Note (2026-12-15):** built: `RecentSearches.jsx`, `recentSearch.service.js` (`SearchForm.test.jsx`, `recentSearch.test.js`, `search.spec.js`). **Note (2026-12-15, P4):** changed: only for users with a login, because the search needs one. The list in the browser is removed. **Confirmed by Sakib on 2026-12-15.** | U, API, E2E | Done |
| R18.4 | Station suggestions | Typing in from/to suggests matching stations (English and Bangla names are both in `stations.json`). **Note (2026-12-15):** the API is built: `GET /api/stations`. The field is built (`SearchForm.test.jsx`, `search.spec.js`). **Confirmed by Sakib (2026-12-15).** | U, E2E | Done |

### R19. Ticket verification

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R19.1 | Verify a ticket | Entering the random 10-character PNR or scanning its QR (BR-26) returns "real" with limited details for a CONFIRMED ticket, "real, but the journey is over" after the arrival, "cancelled" or "cancelled and refunded", and "fake" for a PNR that does not exist (answers changed by Sakib, 2026-12-15). **Note (2026-12-15, P6 part 1):** built: `GET /api/tickets/:pnr`, `VerifyTicketPage.jsx`, `TicketPage.jsx` (`ticket.test.js`, `ticket.test.jsx`, `ticket.spec.js`). **Confirmed by Sakib on 2026-12-15.** | U, API, E2E | Done |
| R19.2 | All roles can use it | USER, ORGANIZER, COUNTER_STAFF, TTE and ADMIN can all verify. Guests cannot (BR-26). NID and phone are masked in the result. **Note (2026-12-15, P6 part 1):** built and tested with all 5 roles and a guest (`ticket.test.js`). **Confirmed by Sakib on 2026-12-15.** | API | Done |
| R19.3 | Tamper-proof identifier | Ticket identifiers cannot be guessed or forged (for example a random id or a signed code). **Note (2026-12-15, P6 part 1):** built: 10 random signs from `crypto.randomBytes`, and at most 30 checks per minute (`pnr.test.js`, `ticket.test.js`). **Confirmed by Sakib on 2026-12-15.** | U | Done |

### R20. Train information

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R20.1 | Train timetable | For any train, the page shows every stop in order with arrival and departure times (including next-day `+1` times) and the off day. **Note (2026-12-15):** the API is built: `GET /api/trains/:number` (`travel.test.js`). The page is built (`TrainInfoPage.jsx`, `Timetable.jsx`, `trains.test.jsx`, `search.spec.js`). **Confirmed by Sakib (2026-12-15).** | U, API, E2E | Done |
| R20.2 | Train route | The page shows the route (ordered stations with km). **Note (2026-12-15):** the API is built, with km. The page is built (`trains.test.jsx`). **Note (2026-12-15):** people find a train by number or name, in English or Bangla (`TrainSearch.jsx`). **Confirmed by Sakib (2026-12-15).** | API, E2E | Done |

### R21. Profile and purchase history

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R21.1 | View / edit profile | The user can see their profile. Name is editable; email and phone only with a new OTP; NID is not editable (BR-36). **Note (2026-12-14):** the API is built in P2 subtask 3. Code: `profile.service.js`. Tests: `profile.test.js`. **Note (2026-12-15):** the page is built (`ProfilePage.jsx`, `SmsPage.jsx`, `ProfilePage.test.jsx`, `profile.spec.js`). **Confirmed by Sakib (2026-12-14)** with the merge of P2. | API, E2E | Done |
| R21.2 | Change password | Requires the current password; the new one is hashed with bcrypt; refresh tokens are revoked (BR-04). **Note (2026-12-14):** the API is built in P2 subtask 3: only the current device stays logged in. Code: `profile.service.js`, `auth.service.js`. Tests: `profile.test.js`. Since subtask 4 part 1, old access tokens also stop at once (`attacks.test.js`). **Note (2026-12-15):** the page is built (`ProfilePage.jsx`, `profile.spec.js`). **Confirmed by Sakib (2026-12-14)** with the merge of P2. | U, API | Done |
| R21.3 | Purchase history | Two lists with status: upcoming (the next train first) and past or refunded (the newest first). Unpaid holds are not in the lists (changed by Sakib, 2026-12-15). **Note (2026-12-15, P6 part 1):** built: `GET /api/bookings`, `GET /api/bookings/past`, `MyBookingsPage.jsx` (`ticket.test.js`, `MyBookingsPage.test.jsx`, `ticket.spec.js`). **Confirmed by Sakib on 2026-12-15.** | API, E2E | Done |
| R21.4 | Cancel from history | Upcoming tickets have a cancel button that starts the R22 flow. The button is hidden or disabled when cancellation is not allowed. **Note (2026-12-16, P7 part 1):** built: each upcoming ticket in "My bookings" has "Cancel ticket", or a short text that says why not (`BookingRow.jsx`, `CancelPage.jsx`, `cancel.spec.js`). **Confirmed by Sakib on 2026-12-16.** | E2E | Done |

### R22. Refund and cancellation policy

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R22.1 | Slab: more than 48 h | Deduction = max(10% of base fare, flat minimum: BDT 40 AC, BDT 30 First Class, BDT 25 Shovan/Other). **Note (2026-12-16, P7 part 1):** built as one row of a table (`REFUND_SLABS` in `business.js`, `domain/refundPolicy.js`, `refundPolicy.test.js`). The time counts until the departure at the first station of the train, and the minimum is for each seat (Sakib, 2026-12-16). **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R22.2 | Slab: 24 to 48 h | Deduction = max(25% of base fare, BDT 40). **Note (2026-12-16, P7 part 1):** built, see R22.1. **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R22.3 | Slab: 12 to 24 h | Deduction = max(50% of base fare, BDT 40). **Note (2026-12-16, P7 part 1):** built, see R22.1. **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R22.4 | Slab: 6 to 12 h | Deduction = max(75% of base fare, BDT 40). **Note (2026-12-16, P7 part 1):** built, see R22.1. **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R22.5 | Slab: less than 6 h or after departure | No refund; online cancellation is not allowed. **Note (2026-12-16, P7 part 1):** built: the server answers 409 `TOO_LATE`, also when the limit is crossed while the user types the code (`cancellation.test.js`). **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R22.6 | Exact slab boundaries | Each exact boundary (48 h, 24 h, 12 h, 6 h) belongs to the slab that is cheaper for the passenger, for example exactly 48 h = "more than 48 h" slab; the deduction never exceeds the base fare (BR-38). Tested with a fixed fake clock. **Note (2026-12-16, P7 part 1):** built: every boundary is tested exactly, and 1 millisecond later (`refundPolicy.test.js`). **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R22.7 | Service charge never refunded | The BDT 20 per seat service charge is never refunded on passenger-initiated cancellation. **Note (2026-12-16, P7 part 1):** built (`refundPolicy.test.js`, `cancellation.test.js`). Part 2 asks if the railway gives it back when it cancels the train itself. **Confirmed by Sakib on 2026-12-16.** | U | Done |
| R22.8 | Channel separation | Online tickets are refunded online; counter tickets cannot be refunded online and use the counter refund flow for COUNTER_STAFF (BR-39). **Note (2026-12-16, P8 part 3):** built and tested: the counter refunds only counter tickets, with PNR and NID (`counterRefund.service.js`, `RefundPage.jsx`). **Confirmed by Sakib on 2026-12-16.** | API | Done |
| R22.9 | No modification | There is no API to change date, train, class or passenger name/NID on an issued ticket. **Note (2026-12-16, P7 part 1):** tested: PUT, PATCH and DELETE on a booking or ticket do not exist (`cancellation.test.js`). **Confirmed by Sakib on 2026-12-16.** | API (negative) | Done |
| R22.10 | Eid no-refund rule | Tickets for trips marked as Eid / special-holiday sales cannot be cancelled or refunded (the trip's `specialOccasion` flag set by the organizer, BR-40). **Note (2026-12-16, P7 part 1):** the column `Trip.specialOccasion` and the rule are built and tested. **Note (2026-12-16, P8 part 1):** XTRA seats are not refundable either, and the buyer reads this before the hold. **Note (2026-12-16, P8 part 2):** tickets for holiday trains are built: no cancellation, and the buyer reads it before the hold (`holidayTrains.test.js`, `holidayTrain.spec.js`). **Confirmed by Sakib on 2026-12-16.** **The rule was confirmed by Sakib on 2026-12-16.** | U, API | Done |
| R22.11 | Railway-initiated cancellation | When an organizer or admin cancels a trip, every confirmed ticket on it gets a 100% fare refund. **Note (2026-12-16, P7 part 2):** built for the admin: 100% back with the service charge (decided by Sakib, 2026-12-16), email, SMS, and the search shows the train as cancelled (`tripCancellation.service.js`, `TripsPage.jsx`, `tripCancellation.test.js`, `tripCancel.spec.js`). The organizer uses the same function since P8 part 1 (`staffTrip.routes.js`, `/organizer/trips`). **Confirmed by Sakib on 2026-12-16.** | I, API, C, E2E | Done |
| R22.12 | Online refund workflow | From purchase history: eligibility check (departure − now ≥ 6 h) → OTP to registered mobile (simulated SMS, BR-01) → seats released immediately in the same transaction → refund record queued → status shown to the user. Settlement to the original payment source within 8 working days is fully simulated behind an adapter (BR-41). **Note (2026-12-16, P7 part 1):** built: amount, code by simulated SMS, cancellation in one transaction, email, and a simulated payout after about 10 minutes (`refund.service.js`, `simulatedRefund.js`, `cancellation.test.js`, `cancel.spec.js`). **Confirmed by Sakib on 2026-12-16.** | I, API, C, E2E | Done |

- **FE:** cancellation dialog with refund preview, OTP step, refund status.
- **BE:** refund policy (Strategy pattern candidate for slabs), cancellation service, refund adapter.
- **DB:** `Refund` (booking, deduction, refundable amount, status, created_at), trip `specialOccasion` flag (BR-40), trip `cancelledAt`, `cancelReason` and `cancelledById`.

### R23. SOLID and design patterns

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R23.1 | SOLID visible | Each applied principle is named with a real example in `docs/ARCHITECTURE.md`. **Note (2026-12-14):** first examples are in `docs/ARCHITECTURE.md` section 16; more come with the features. **Note (2026-12-17, P9 part 5):** the examples in section 16 are compared with the code and corrected. Waits for the check by Sakib. | M (review) | In Progress |
| R23.2 | Valid patterns only | Each pattern used is listed with the real problem it solves (candidates: Strategy for fare/refund, State for booking, Factory for seat maps, Adapter for payment/email/SMS, Observer for seat updates). No pattern without a problem. **Note (2026-12-14):** `docs/ARCHITECTURE.md` section 16 lists the planned patterns; Repository is used in `backend/src/repositories/` and Factory in `backend/src/domain/seatLayouts.js`. **Note (2026-12-17, P9 part 5):** all patterns of section 16 are in the code. Waits for the check by Sakib. | M (review) | In Progress |

### R24. Coach composition per train

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R24.1 | All standard classes on every train | Every trip gets coaches of all classes except berths. **Confirmed by Sakib (2026-12-14):** built and tested. | U, I | Done |
| R24.2 | Berths on night trains only | AC_B and F_BERTH are added only to night trains (BR-16). **Confirmed by Sakib (2026-12-14):** built and tested. | U | Done |
| R24.3 | Coach counts | Every train uses the same default (BR-42): AC_B 1, F_BERTH 1, AC_S 2, SNIGDHA 3, F_SEAT 2, F_CHAIR 2, S_CHAIR 4, SHOVAN 6, with berths only on night trains. Night trip = 21 coaches / 1,021 seats; day trip = 19 coaches / 981 seats. SHOVAN has the most coaches; S_CHAIR + SHOVAN hold most capacity. **Confirmed by Sakib (2026-12-14):** built and tested. | U | Done |

### R25. Extra coaches on special occasions

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R25.1 | Organizer adds an extra coach | ORGANIZER can add an extra coach of a chosen class to every day of a period (changed 2026-12-16, BR-40: any train, no holiday mark needed). At most 5 per train and day, and 30 days per period. It comes on top of the BR-42 default composition, and can be removed while nobody has a seat in it. **Note (2026-12-16, P8 part 1):** built and tested. **Confirmed by Sakib on 2026-12-16.** | API, E2E | Done |
| R25.2 | Surcharge | Seats in an extra coach cost +20% for SHOVAN class and +30% for SNIGDHA and "upper classes". +20% for SHOVAN and S_CHAIR, +30% for all other classes (BR-43). **Note (2026-12-16, P8 part 1):** built and tested (`fare.test.js`, `extraCoaches.test.js`). **Confirmed by Sakib on 2026-12-16.** | U, API | Done |
| R25.3 | Surcharge and refunds | The surcharge is part of the base fare for refunds (BR-43) and is applied after the minimum-fare floor (BR-24). **Note (2026-12-16, P8 part 1):** built and tested (`fare.test.js`, `extraCoaches.test.js`). XTRA tickets cannot be cancelled by the passenger, so this matters only when the railway cancels the train. **Confirmed by Sakib on 2026-12-16.** | U, API | Done |

### R26. Seat colours

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R26.1 | Four seat states with colours | White = available, dark = selected by me, green = in progress (seats held by anyone else, HELD / PENDING_PAYMENT, BR-44), orange = booked. A legend is shown. The colours match the screenshots in `docs/seat-layouts/`. Colour is not the only signal (label or icon too, for accessibility). **Note (2026-12-15, P4 part 2):** built: `SeatGrid.jsx` (`SeatPage.test.jsx`). Every state has a sign and a word too. **Confirmed by Sakib on 2026-12-15.** | U, E2E | Done |

### R27. Seat layouts

Checked against the 8 images in `docs/seat-layouts/` (2026-12-11). All 8 images are present. The totals in the images match the document.

| ID | Category | Image file | Total (doc) | Total (image) | Rows × columns (doc) | What the image shows | Status |
|---|---|---|---|---|---|---|---|
| R27.1 | AC_B | `AC_B.png` | 18 | 18 | 9 × 2 | 2 berths per row. Groups of 2 (single cabin) and 4 (double cabin): 1–2, 3–6, 7–8, 9–10, 11–12, 13–16, 17–18. **Confirmed by Sakib (2026-12-14):** built and tested. | Done |
| R27.2 | F_BERTH | `F_BERTH.png` (renamed by Sakib, U9 answered) | 22 | 22 | 11 × 2 | 2 berths per row, labels look like "LO-n" (lower) and "UP-n" (upper). Groups: 1–4, 5–8, 9–10, 11–12, 13–14, 15–18, 19–22. **Confirmed by Sakib (2026-12-14):** built and tested. | Done |
| R27.3 | AC_S | `AC_S.png` | 33 | 33 | 11 × 3 | 3 seats per row, numbered right to left. 6-seat facing groups (1–6, 7–12, 22–27, 28–33) and single rows (13–15, 16–18, 19–21). **Confirmed by Sakib (2026-12-14):** built and tested. | Done |
| R27.4 | F_SEAT | `F_SEAT.png` | 33 | 33 | 11 × 3 | Same arrangement as AC_S. **Confirmed by Sakib (2026-12-14):** built and tested. | Done |
| R27.5 | F_CHAIR | `F_CHAIR.png` | 54 | 54 | 14 × 4 | 2 + aisle + 2. First and last rows have 3 seats (2 left, 1 right). **Confirmed by Sakib (2026-12-14):** built and tested. | Done |
| R27.6 | S_CHAIR | `S_CHAIR.png` | 60 | 60 | **16 × 4 (BR-45)** | 2 + aisle + 2, two sections with an entry gap. **Decision BR-45: use the document's 16 rows and 60 seats** (the image appears to show 17 rows). Empty places: rows 1–2 left window and rows 15–16 right window (door/washroom ends, BR-45 grid). Acceptance: the generated S_CHAIR coach has 16 rows, 60 seats, 4 non-seat cells at those positions. **Confirmed by Sakib (2026-12-14):** built and tested. | Done |
| R27.7 | SHOVAN | `SHOVAN.png` | 56 | 56 | 17 × 4 | 2 + aisle + 2, two sections. 2 single seats top-left, 2 single seats bottom-right. Matches the document. **Confirmed by Sakib (2026-12-14):** built and tested. | Done |
| R27.8 | SNIGDHA | `SNIGDHA.png` | 55 | 55 | **16 × 4 (BR-45)** | 2 + aisle + 2, two sections. **Decision BR-45: use the document's 16 rows and 55 seats** (the image appears to show 15 rows). Empty places: row 1 has only the left-window seat; rows 15–16 have only the right-window seat (door/washroom ends, BR-45 grid). Acceptance: the generated SNIGDHA coach has 16 rows, 55 seats, 9 non-seat cells at those positions. **Confirmed by Sakib (2026-12-14):** built and tested. | Done |

Notes:
- The images are small (about 200 to 300 pixels wide), so individual seat labels are hard to read. Seat totals were counted from the images; seat-number order was read where possible. Row counts follow the document (BR-45). The empty places in the 16-row S_CHAIR and SNIGDHA grids are the door/washroom areas at both ends of the coach; the exact grids are in BUSINESS_RULES.md BR-45 (U6). Seats are numbered front to back; inside a row, left to right in SHOVAN, F_CHAIR, AC_B and F_BERTH, and right to left in AC_S, F_SEAT, S_CHAIR and SNIGDHA (BR-45, corrected 2026-12-14).
- Coach codes in the screenshots look like Bangla letters (for example KA, KHA, GA, CHA, THA, SCHA). Labels use the same style: coach code + seat number, for example `KA-12`; berths use `LO` / `UP` (BR-46).
- Each layout must be stored as data (config), and a Factory builds the seat map from it (R2.4). Acceptance: for every category, the generated seat count equals the total above.

### R28. Engineering requirements

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R28.1 | Clear layers | Route → Controller → Service → Repository → Database. Controllers have no business logic; services never touch `req`/`res` (CLAUDE.md section 8). **Note (2026-12-17, P9 part 5):** searched the whole backend: the health check was the only SQL outside the repositories. It has `health.repository.js` now. Waits for the full test on GitHub and the check by Sakib. | M (review) | In Progress |
| R28.2 | Patterns where they fit | See R23.2. Like R23.2. Waits for the check by Sakib. | M | In Progress |
| R28.3 | SOLID visible | See R23.1. Like R23.1. Waits for the check by Sakib. | M | In Progress |
| R28.4 | Minimum unit tests | Unit tests exist at least for: booking status transitions, pricing strategies, hold expiry, refund rule. **Note (2026-12-15):** exist for the status (`bookingStateMachine.test.js`), prices (`fare.test.js`) and the end of a hold (`holdTimers.test.js`). **Note (2026-12-16):** the refund rule has its tests now (`refundPolicy.test.js`). **Note (2026-12-17, P9 part 5):** all four topics have unit tests. Waits for the full test on GitHub and the check by Sakib. | U | In Progress |
| R28.5 | CI | On every push and pull request: lint + build + unit tests, and a coverage report is produced. **Confirmed by Sakib (2026-12-14):** `ci.yml` runs on GitHub and creates the report artifacts. **Note (2026-12-15):** the browser tests have their own file, `e2e.yml`, only for pull requests. | M (CI run) | Done |
| R28.6 | CD | On merge to `main`: automatic deployment of frontend and backend. Hosting: Vercel (frontend), Render (backend), Supabase (DB), Upstash (Redis) (BR-47). CD runs on `main`, which only receives `dev` through an approved pull request (BR-48). **Note (2026-12-17, P9 part 4):** built: `deploy.yml`, `vercel.json`, `backend/live/` (`live.test.js`, `deployment.test.js`). Done after the first real deployment. **Online since 2026-12-17. Confirmed by Sakib on 2026-12-17.** | M | Done |

### R29. Repository requirements

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R29.1 | Public GitHub repo with real history | The repo `github.com/mdnazmusakib/eTrainTicket` is public (confirmed by Sakib, U8) and has commits across the build days. **Note (2026-12-14):** the repo is public and has commits from several days; checked again at delivery in P9. **Note (2026-12-17, P9 part 5):** the project is public, with commits from several days. Waits for the check by Sakib. | M | In Progress |
| R29.2 | Professional branching | Work happens on `feature/...` branches; `main` stays stable and deployable; nothing is pushed directly to `main`. Approved strategy (BR-48): pull requests for feature → `dev` and for `dev` → `main`; `main` only changes with Sakib's approval. **Note (2026-12-14):** one feature branch per main task, one pull request into `dev`. Branch protection is not switched on yet. **Note (2026-12-17, P9 part 4):** the steps for the branch protection are in `docs/setup/deployment.md`, step 8. **Confirmed by Sakib on 2026-12-17.** | M | Done |
| R29.3 | Conventional Commits | Every commit message follows Conventional Commits; no "update", "fix" or "final" messages. **Note (2026-12-14):** the very first commit, "first commit", is a known exception. Sakib decided on 2026-12-13 to leave it. **Note (2026-12-17, P9 part 5):** all commits checked: only "first commit" breaks the rule. Waits for the check by Sakib. | M | In Progress |
| R29.4 | README.md | Contains setup and run instructions, live URLs, demo credentials (fictional only, never real admin passwords, BR-49) and the CI status badge. **Note (2026-12-14):** setup, run, test and CI badge are written; live URLs and demo credentials come in P9. **Note (2026-12-17, P9 part 5):** finished, with the live address. **Changed by Sakib (2026-12-17):** no shared demo password. The README shows how to register with invented data. Waits for the check by Sakib. | M | In Progress |
| R29.5 | ARCHITECTURE.md | Contains an architecture diagram, the layers, and every design pattern with the reason it was used. **Note (2026-12-14):** the file has diagrams, layers and patterns; it is completed in P9. **Note (2026-12-17, P9 part 5):** compared with the code; old names are removed. Waits for the check by Sakib. | M | In Progress |

### R30. Tools and technologies

| ID | Sub-requirement | Acceptance criteria | Tests | Status |
|---|---|---|---|---|
| R30.1 | Required tools are used | The project uses: JWT, bcrypt, Zod (the document says "zod/joi"; CLAUDE.md picks Zod), Redis, a Redis lock, TTL, row locks, rate limiting, Supabase PostgreSQL, Node, Express, JavaScript, React, Tailwind CSS, CI/CD and the tests in R16. Any extra tool needs approval first (CLAUDE.md section 2). Redis: Upstash for development and the demo, a container in CI, own `SET NX PX` lock (BR-31). **Note (2026-12-17, P9 part 5):** every tool of the list is in use. Waits for the check by Sakib. | M | In Progress |

### DB. Database security (added 2026-12-15, not in the feature document)

From the database check of 2026-12-14. Sakib asked to do these later, because they cost nothing: each one uses only PostgreSQL, Supabase settings or our own code.

| ID | Sub-requirement | Acceptance criteria | Phase | Tests | Status |
|---|---|---|---|---|---|
| DB1 | The database refuses wrong user data | A wrong phone, NID, email, name or password hash, and a second admin, are refused by the database itself. Code: migration `add_user_rules`. Tests: `userRules.test.js`. **Confirmed by Sakib (2026-12-14)** with the merge of P2. | P2 | I | Done |
| DB2 | Two database users | The migrations use one user, and the running app another one that can only read and write rows. A test shows that the app user cannot drop a table. **Note (2026-12-17, P9 part 3):** built: `prisma/online/roles.js`. `npm run online:check` tries 6 forbidden things as the app user, also on GitHub in every CI run. All were refused on a test server. **Tried on the real Supabase by Sakib (2026-12-17):** all attacks were refused. **Confirmed by Sakib on 2026-12-17.** | P9 | I, M | Done |
| DB3 | No open door in Supabase | The Data API of Supabase is switched off, or row security is on for every table. A request with the public key returns no data. **Note (2026-12-17, P9 part 3):** built: the guide switches the Data API off, the rights of its users are taken away (`roles.js`), and `online:check` tries the public key. **Tried on the real Supabase by Sakib (2026-12-17):** no data, and the public users have no right to read. The answer was an error (503 PGRST002). Sakib looked: "Enable Data API" is off. **Confirmed by Sakib on 2026-12-17.** | P9 | M | Done |
| DB4 | Encrypted connection | The app connects only with SSL and checks the certificate. A connection without SSL fails. **Note (2026-12-17, P9 part 3):** built: `lib/databaseConnection.js` (`databaseConnection.test.js`). Tried on a test server with encryption: a wrong certificate and a connection without encryption were refused. **Tried on the real Supabase by Sakib (2026-12-17):** a connection without encryption and one without our certificate were refused. **Confirmed by Sakib on 2026-12-17.** | P9 | M | Done |
| DB5 | Personal data is masked | NID, phone and email are masked on staff screens and never appear in full in logs. **Note (2026-12-16, P8 part 3):** the counter pages show only the last 4 digits of NID and phone, and the admin page hides the email. **Note (2026-12-17, P8 part 5):** the TTE pages hide NID and phone too. Confirmed by Sakib (2026-12-16). **Note (2026-12-17, P9 part 1):** the logs show no personal data, tested with real database errors (`lib/logger.js`, `logger.test.js`). ESLint does not allow `console` in `src/`. **Confirmed by Sakib on 2026-12-17.** | P8, P9 | API, M | Done |
| DB6 | Backups | A `pg_dump` backup runs on a plan, and restoring one into an empty database was tried successfully. **Note (2026-12-17, P9 part 3):** built: `prisma/online/backup.js`, `restoreTest.js` (`onlineDatabase.test.js`). A backup of a test server was restored into a new server. **2026-12-17:** the first real backup has 258 KB. The restore worked (122 trains, 1,300 trips), and Windows starts the backup every day at 20:00. **Confirmed by Sakib on 2026-12-17.** | P9 | M | Done |
| DB7 | Current PostgreSQL | The local PostgreSQL 16.3 is updated to the newest 16.x (Sakib installs it, after a backup). **Note (2026-12-17):** guide: `docs/setup/postgresql-update.md`. **Done by Sakib on 2026-12-17:** 16.16 runs, 123 trains are there, both databases are up to date. **Confirmed by Sakib on 2026-12-17.** | soon | M | Done |

---

## 3. Engineering requirements map (from CLAUDE.md and R28 to R30)

| Item | Where it is required | Phase |
|---|---|---|
| ESLint + Prettier, JSDoc | CLAUDE.md section 2 | P0 |
| `docs/learn/` excluded from lint, tests, coverage, CI | CLAUDE.md section 4, beginner-to-industrial skill | P0 |
| CI: lint + build + unit tests + coverage on every push / PR | R28.5 | P0 (grows each phase) |
| CD on merge to `main` | R28.6 | P9 |
| Branching: `main` / `dev` / `feature/*` | CLAUDE.md section 7, R29.2 | P0 onward |
| README with badge, live URLs, demo credentials | R29.4 | P0 (skeleton), P9 (final) |
| ARCHITECTURE.md, BUSINESS_RULES.md, LEARNING_LOG.md | CLAUDE.md section 9, R29.5 | P0 onward |

## 4. Data facts checked during the audit

- `data/stations.json`: 225 stations, fields `code`, `nameEn`, `nameBn`; no duplicate codes.
- `data/trains_updated.json`: 122 trains, fields `number`, `nameEn`, `nameBn`, `offDay`, `stops`, `offDayNames`; no duplicate train numbers. Each stop has `station`, `km` and `arrive`/`depart`. Every station code used in the stops exists in `stations.json`. Km values always increase along a route. Routes are 149 to 537 km long; 2 to 24 stops per train.
- `offDay`: 0 = Sun ... 6 = Sat, `null` = runs daily (22 trains). This matches `offDayNames` for all 122 trains.
- Times with a `+1` suffix (for example `00:28+1`) mean the next day. 29 trains have such times. 26 trains start at or after 20:00, and 1 starts before 05:00. This matters for the night-train rule (BR-16: a `+1` time OR departure from origin between 20:00 and 05:00).
- The train file has no coaches, fares or seats; those must be generated (CLAUDE.md section 3).
