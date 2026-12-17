# Graph Report - eTrainTicket  (2026-12-17)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 2237 nodes · 7358 edges · 100 communities (92 shown, 8 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 551 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- toServiceDate
- container.js
- LoadState
- runLoadTest.js
- bookings.js
- sslcommerz.js
- helpers.js
- business.js
- TextField
- holidayTrain.service.js
- dates.js
- ticketCounter.repository.js
- formatFare
- booking.repository.js
- testDatabase.js
- createPaymentService
- booking.service.js
- PageHeading
- ConflictError
- tte.service.js
- authorizedRequest
- AppRoutes.jsx
- SeatPage.jsx
- testApp.js
- onlineDatabase.test.js
- HoldPanel.jsx
- app.js
- ExtraCoachesPage.jsx
- createSeatUpgradeService
- TrainPage.jsx
- messages.js
- counter.routes.js
- fields.js
- booking.validator.js
- server.js
- organizer.validator.js
- env.js
- admin.routes.js
- add
- api/extraCoaches.test.js
- loadTest.k6.js
- profile.service.js
- holidayTrains.test.js
- createAuthService
- setup.js
- databaseConnection.js
- windowStore.test.js
- ref_tests_openapp
- SeatPage.test.jsx
- waitForVersion.js
- redis.js
- allRoutes.test.js
- check.js
- tte.routes.js
- Layout.jsx
- oneTimeCode.service.js
- rateLimiter.js
- createProfileService
- createPrismaClient
- health.test.js
- holidayTrain.repository.js
- referenceData.validator.js
- user.repository.js
- tripCancellation.test.js
- upgrade.test.js
- isChosen
- auth.service.js
- UnauthorizedError
- BackendStatus.jsx
- ref_tests_fakebackend
- ref_testing_library_react
- Timetable.jsx
- settings.js
- createTestGateway
- staffTrip.routes.js
- stopServer.js
- seatUpdates.js
- sessionCookie.js
- seatUpdates.test.js
- counter.test.jsx
- HolidayTrainsPage.test.jsx
- trains.test.jsx
- tte.test.jsx
- bookingStateMachine.test.js
- lockStore.test.js
- deployment.test.js
- holdWait.test.js
- otherTabs.test.jsx
- recentSearch.repository.js
- fakeVercel.js
- eslint.config.js
- SearchForm.test.jsx
- TripsPage.test.jsx
- emailLog.repository.js
- ForbiddenError
- clientIp.js
- CancelPage.test.jsx
- ExtraCoachesPage.test.jsx
- feedback.test.jsx
- ProfilePage.test.jsx

## God Nodes (most connected - your core abstractions)
1. `authorizedRequest()` - 90 edges
2. `LoadState()` - 67 edges
3. `PageHeading()` - 60 edges
4. `useApi()` - 60 edges
5. `ConflictError` - 54 edges
6. `NotFoundError` - 48 edges
7. `createTestClient()` - 45 edges
8. `createServices()` - 43 edges
9. `formatFare()` - 42 edges
10. `TextField()` - 41 edges

## Surprising Connections (you probably didn't know these)
- `listCash()` --calls--> `findDoneBy()`  [EXTRACTED]
  backend/src/services/tte.service.js → backend/src/repositories/upgrade.repository.js
- `RecentSearches()` --indirect_call--> `authorizedRequest()`  [INFERRED]
  frontend/src/features/search/RecentSearches.jsx → frontend/src/api/session.js
- `SearchForm()` --indirect_call--> `authorizedRequest()`  [INFERRED]
  frontend/src/features/search/SearchForm.jsx → frontend/src/api/session.js
- `Results()` --indirect_call--> `authorizedRequest()`  [INFERRED]
  frontend/src/features/search/SearchPage.jsx → frontend/src/api/session.js
- `TodayPage()` --indirect_call--> `authorizedRequest()`  [INFERRED]
  frontend/src/features/counter/TodayPage.jsx → frontend/src/api/session.js

## Import Cycles
- None detected.

## Communities (100 total, 8 thin omitted)

### Community 0 - "toServiceDate"
Cohesion: 0.06
Nodes (52): COACH_CODES, HOLD_WAIT_MINUTES, COACH_CLASSES, getCoachClass(), buildCoaches(), buildCoachList(), buildExtraCoaches(), listDates() (+44 more)

### Community 1 - "container.js"
Cohesion: 0.08
Nodes (27): createSimulatedRefund(), createServices(), ALLOWED_MOVES, keepsSeats(), createEventBus(), { EventEmitter }, cron, createCache() (+19 more)

### Community 2 - "LoadState"
Cohesion: 0.11
Nodes (38): BrokenLink(), LoadState(), BookingPage(), ConfirmingPanel(), Amounts(), CancelPage(), NO_CANCELLATION, RULES (+30 more)

### Community 3 - "runLoadTest.js"
Cohesion: 0.06
Nodes (42): main(), readAdminSettings(), ENV_FILE, fs, loadEnv(), path, bcrypt, hashPassword() (+34 more)

### Community 4 - "bookings.js"
Cohesion: 0.09
Nodes (38): createPnr(), PNR_PATTERN, { randomBytes }, { randomUUID }, request, REDIS_IS_DOWN, request, request (+30 more)

### Community 5 - "sslcommerz.js"
Cohesion: 0.06
Nodes (42): createCompanyApi(), ask(), checkPage(), DOWN, getAddresses(), NO_ADDRESS, toPaisa(), createPaymentGateways() (+34 more)

### Community 6 - "helpers.js"
Cohesion: 0.10
Nodes (37): ADMIN, createPerson(), { expect }, expectFits(), finishJourney(), getDay(), getSeat(), holdFirstSeat() (+29 more)

### Community 7 - "business.js"
Cohesion: 0.07
Nodes (34): CACHE_SECONDS, DEFAULT_COACHES, EMAIL_RETRY_MINUTES, EXTRA_COACH_SURCHARGE_PERCENT, RATES_PAISA_PER_KM, REFUND_EARLY_MINIMUM_PAISA, REFUND_SLABS, SALES_CLOSE_MINUTES (+26 more)

### Community 8 - "TextField"
Cohesion: 0.13
Nodes (30): changeRole(), findUser(), register(), connectOtherTabs(), ConfirmButton(), EyeIcon(), FormPage(), PasswordField() (+22 more)

### Community 9 - "holidayTrain.service.js"
Cohesion: 0.08
Nodes (39): HOLIDAY_NUMBERS, buildHolidayStops(), getNextNumber(), isHolidayNumber(), toStopTime(), toTotal(), isNightTrain(), runsAsNightTrain() (+31 more)

### Community 10 - "dates.js"
Cohesion: 0.12
Nodes (33): useTripLink(), SellPage(), HomePage(), LoginPrompt(), TrainSearch(), RecentSearches(), SearchList(), saveRecentSearch() (+25 more)

### Community 11 - "ticketCounter.repository.js"
Cohesion: 0.09
Nodes (38): isHold(), toPersonKey(), deleteReservations(), findOverdueIds(), findTakenSeats(), lockCoaches(), updateBooking(), insertEmails() (+30 more)

### Community 12 - "formatFare"
Cohesion: 0.12
Nodes (34): cancelTicket(), findTicket(), payRefund(), post(), sellStandingTicket(), sellTicket(), AmountList(), BookingResult() (+26 more)

### Community 13 - "booking.repository.js"
Cohesion: 0.08
Nodes (37): HOLD_STATUSES, SEAT_STATUSES, toRating(), DETAILS, findBooking(), findOldBookings(), findOpenBookings(), findPastBookings() (+29 more)

### Community 14 - "testDatabase.js"
Cohesion: 0.10
Nodes (22): NOW, request, express, request, FILES, http, request, request (+14 more)

### Community 15 - "createPaymentService"
Cohesion: 0.09
Nodes (36): createCompanyPause(), findById(), findByKey(), findByTranId(), findOpenElsewhere(), findOrder(), findToCheck(), hasOpenPage() (+28 more)

### Community 16 - "booking.service.js"
Cohesion: 0.10
Nodes (29): describeBooking(), describePassenger(), formatPlaceLabel(), getPassenger(), maskNumber(), describeCounterTicket(), getCancellation(), isRefundable() (+21 more)

### Community 17 - "PageHeading"
Cohesion: 0.11
Nodes (25): resendCode(), verifyEmail(), sendFeedback(), PagedList(), PageHeading(), asRahim, TwoSteps(), FeedbackListPage() (+17 more)

### Community 18 - "ConflictError"
Cohesion: 0.10
Nodes (36): maskEmail(), ConflictError, NotFoundError, countForTrip(), findIdsOnCancelledTrips(), findPaid(), findDueRefunds(), insertRefund() (+28 more)

### Community 19 - "tte.service.js"
Cohesion: 0.10
Nodes (33): canGetSeat(), getTrainPosition(), isOnTrain(), findNextReservations(), findStandingTickets(), findTicketsByNid(), findNotified(), insertNotice() (+25 more)

### Community 20 - "authorizedRequest"
Cohesion: 0.11
Nodes (28): login(), logout(), cancelBooking(), requestCancelCode(), changeName(), changePassword(), confirmEmailChange(), confirmPhoneChange() (+20 more)

### Community 21 - "AppRoutes.jsx"
Cohesion: 0.11
Nodes (30): App(), Loading(), AuthContext, AuthProvider(), NotFoundPage(), AppRoutes(), BookingPage, CancelPage (+22 more)

### Community 22 - "SeatPage.jsx"
Cohesion: 0.14
Nodes (25): watchSeats(), tryAgain(), getAccessToken(), countSeats(), getSaleNote(), getStandingNote(), ContinueBar(), LostSeatsDialog() (+17 more)

### Community 23 - "testApp.js"
Cohesion: 0.08
Nodes (20): createMemoryWindowStore(), NOW, request, jwt, KARIM, RAHIM, request, { setTimeout: sleep } (+12 more)

### Community 24 - "onlineDatabase.test.js"
Cohesion: 0.12
Nodes (26): fs, log(), main(), path, chooseBackups(), chooseOldBackups(), fs, path (+18 more)

### Community 25 - "HoldPanel.jsx"
Cohesion: 0.15
Nodes (23): ApiError, apiRequest(), readError(), toMessage(), getTexts(), HoldPanel(), pay(), release() (+15 more)

### Community 26 - "app.js"
Cohesion: 0.14
Nodes (27): cookieParser, createApp(), express, helmet, createRecentSearchController(), createAuth(), BODY_ERRORS, errorHandler() (+19 more)

### Community 27 - "ExtraCoachesPage.jsx"
Cohesion: 0.14
Nodes (27): addExtraCoaches(), addHolidayTrain(), removeExtraCoaches(), removeHolidayTrain(), AddForm(), COUNTS, ExtraCoachesPage(), getRemovalText() (+19 more)

### Community 28 - "createSeatUpgradeService"
Cohesion: 0.14
Nodes (31): getSegments(), findSeatsAndTrip(), findTripId(), lockBooking(), returnPlace(), findCoachIds(), findDoneBy(), findFreeSeats() (+23 more)

### Community 29 - "TrainPage.jsx"
Cohesion: 0.16
Nodes (21): findTicketsOnTrain(), post(), sellUpgrade(), SelectField(), CashPage(), CoachSeats(), SeatRow(), GiveSeat() (+13 more)

### Community 30 - "messages.js"
Cohesion: 0.17
Nodes (23): getFeedbackPhase(), cancelledEmail(), cancelSms(), feedbackEmail(), formatTaka(), MOMENT_FORMAT, refundPaidEmail(), seatFreeEmail() (+15 more)

### Community 31 - "counter.routes.js"
Cohesion: 0.12
Nodes (21): createCounterController(), createTravelController(), express, express, seatChoice, seatMapSchema, standingChoice, tripIdSchema (+13 more)

### Community 32 - "fields.js"
Cohesion: 0.15
Nodes (20): createProfileController(), express, codeSchema, loginSchema, { z }, code, email, existingPassword (+12 more)

### Community 33 - "booking.validator.js"
Cohesion: 0.13
Nodes (18): RESULTS, createBookingController(), express, express, GAVE_UP, express, bookingIdSchema, cancelSchema (+10 more)

### Community 34 - "server.js"
Cohesion: 0.11
Nodes (14): createJobs(), startJobs(), createDemoMailer(), createMailer(), nodemailer, io, {
  isProduction,
  port,
  databaseUrl,
  jwtSecret,
  originSecret,
  commit,
  payment,
  redisUrl,
  smtp,
}, prisma (+6 more)

### Community 35 - "organizer.validator.js"
Cohesion: 0.12
Nodes (13): createOrganizerController(), countDates(), express, day, extraCoachSchema, holidayPreviewSchema, holidayTrainSchema, planIdSchema (+5 more)

### Community 36 - "env.js"
Cohesion: 0.12
Nodes (18): adminSchema, checkedServerSchema, GROUPS, isOnline(), ONLINE_CHECKS, optionalText, readServerSettings(), readSettings() (+10 more)

### Community 37 - "admin.routes.js"
Cohesion: 0.14
Nodes (13): createAdminController(), express, roleSchema, searchSchema, userIdSchema, { z }, feedbackListSchema, feedbackSchema (+5 more)

### Community 38 - "add"
Cohesion: 0.18
Nodes (18): endPlan(), findCurrentPlans(), findPlan(), findPlans(), findTripsInPeriod(), inPeriod(), insertPlan(), lockPlanCoaches() (+10 more)

### Community 39 - "api/extraCoaches.test.js"
Cohesion: 0.12
Nodes (14): findRegularTrains(), findStops(), findStopsToCopy(), findTimetable(), lockForTripGeneration(), lockTrain(), replaceStops(), upsertTrain() (+6 more)

### Community 40 - "loadTest.k6.js"
Cohesion: 0.16
Nodes (17): asUser(), EXPECT_409, fromVisitor(), getVisitor(), hold(), holdOwnSeat(), holdScenario, options (+9 more)

### Community 41 - "profile.service.js"
Cohesion: 0.14
Nodes (9): AppError, EmailNotSentError, PaymentNotStartedError, TooManyRequestsError, WrongPasswordError, changeEmail(), codeEmail(), codeSms() (+1 more)

### Community 42 - "holidayTrains.test.js"
Cohesion: 0.12
Nodes (11): removeEmptyTrips(), INPUT, { randomUUID }, request, { setTimeout }, buy(), expectOk(), payLate() (+3 more)

### Community 43 - "createAuthService"
Cohesion: 0.24
Nodes (17): deleteAllTokens(), deleteSession(), findToken(), insertToken(), lockSession(), revokeToken(), wasReplacedSince(), createAuthService() (+9 more)

### Community 44 - "setup.js"
Cohesion: 0.24
Nodes (12): main(), migrate(), use(), API_USERS, crypto, findApiUsers(), giveRights(), prepareUsers() (+4 more)

### Community 45 - "databaseConnection.js"
Cohesion: 0.13
Nodes (11): CERTIFICATE_FILE, fs, path, readCertificate(), toConnection(), fs, net, os (+3 more)

### Community 46 - "windowStore.test.js"
Cohesion: 0.16
Nodes (12): createRateLimiter(), hit(), reset(), withFallback(), createRedisWindowStore(), crypto, crypto, { once } (+4 more)

### Community 47 - "ref_tests_openapp"
Cohesion: 0.15
Nodes (3): HELD, OFFER, PAYMENT

### Community 48 - "SeatPage.test.jsx"
Cohesion: 0.14
Nodes (7): choose(), seat(), BOOKING, OFFER, STAFF, openSearch(), url()

### Community 49 - "waitForVersion.js"
Cohesion: 0.27
Nodes (11): readAddresses(), toOrigin(), main(), ask(), checkLimits(), checkWebsite(), ask(), findServerVersion() (+3 more)

### Community 50 - "redis.js"
Cohesion: 0.16
Nodes (6): connectRedis(), { createClient }, createRedisCacheStore(), crypto, { once }, net

### Community 51 - "allRoutes.test.js"
Cohesion: 0.13
Nodes (12): ALL_STAFF, jwt, LOGGED_IN, OWNER, prepare(), PRIVATE, PUBLIC, request (+4 more)

### Community 52 - "check.js"
Cohesion: 0.24
Nodes (12): judgeDataApi(), toShortText(), attempt(), checkDataApi(), checkEncryption(), checkRights(), findRefusal(), FORBIDDEN (+4 more)

### Community 53 - "tte.routes.js"
Cohesion: 0.19
Nodes (11): createTteController(), express, id, text(), pnrSchema, { z }, coachIdSchema, findTicketSchema (+3 more)

### Community 54 - "Layout.jsx"
Cohesion: 0.22
Nodes (6): Layout(), PageErrorBoundary, Frame(), GonePage, UserMenu(), ROLE_PAGES

### Community 55 - "oneTimeCode.service.js"
Cohesion: 0.21
Nodes (10): WrongCodeError, deleteChangeCodes(), deleteCode(), replaceCode(), takeTry(), createOneTimeCodeService(), hashCode(), send() (+2 more)

### Community 56 - "rateLimiter.js"
Cohesion: 0.25
Nodes (6): RATE_LIMITS, createAuthController(), createTicketController(), toDetails(), express, express

### Community 57 - "createProfileService"
Cohesion: 0.25
Nodes (14): changeAddress(), findNewestSms(), updateUser(), createProfileService(), changeName(), changePassword(), checkPassword(), confirmEmailChange() (+6 more)

### Community 58 - "createPrismaClient"
Cohesion: 0.19
Nodes (9): main(), BACKEND, path, PRISMA, { spawnSync }, checkCopy(), createPrismaClient(), { PrismaClient } (+1 more)

### Community 59 - "health.test.js"
Cohesion: 0.24
Nodes (8): createHealthController(), pingDatabase(), createHealthRoutes(), express, createHealthService(), app, ask(), request

### Community 60 - "holidayTrain.repository.js"
Cohesion: 0.21
Nodes (12): endHolidayTrain(), findCurrent(), findCurrentNames(), findCurrentPeriod(), insertHolidayTrain(), isCurrent(), lockAndFindLastNumber(), lockRunningOn() (+4 more)

### Community 61 - "referenceData.validator.js"
Cohesion: 0.23
Nodes (10): checkRoute(), name, referenceDataSchema, reportDuplicates(), stationSchema, stopSchema, stopTime, toRouteMinute() (+2 more)

### Community 62 - "user.repository.js"
Cohesion: 0.18
Nodes (11): createUser(), findLoginByPhone(), findUserByPhone(), hasAdmin(), isValueUsed(), { Prisma }, PUBLIC_FIELDS, raiseTokenVersion() (+3 more)

### Community 63 - "tripCancellation.test.js"
Cohesion: 0.21
Nodes (8): buy(), { randomUUID }, request, { setTimeout }, startPayment(), createMemoryCacheStore(), NO_CACHE, TRAIN

### Community 64 - "upgrade.test.js"
Cohesion: 0.23
Nodes (7): buySeat(), buyStanding(), expectOk(), pay(), { randomUUID }, request, SALMA

### Community 65 - "isChosen"
Cohesion: 0.32
Nodes (10): Legend(), Seat(), SeatGrid(), renderPlace(), Sign(), STATES, toggle(), isChosen() (+2 more)

### Community 66 - "auth.service.js"
Cohesion: 0.25
Nodes (7): createRefreshToken(), crypto, hashRefreshToken(), jwt, readAccessToken(), toSeconds(), crypto

### Community 67 - "UnauthorizedError"
Cohesion: 0.22
Nodes (10): UnauthorizedError, findPasswordHash(), findTokenOwner(), findUser(), identify(), isPasswordOf(), createVerificationService(), findUnverifiedUser() (+2 more)

### Community 68 - "BackendStatus.jsx"
Cohesion: 0.31
Nodes (5): getHealth(), BackendStatus(), STATUS_VIEW, useBackendHealth(), checkHealth()

### Community 71 - "Timetable.jsx"
Cohesion: 0.35
Nodes (8): StarIcon(), TrainRating(), Fact(), getTravelTime(), OFF_DAYS, parseTime(), Time(), Timetable()

### Community 72 - "settings.js"
Cohesion: 0.25
Nodes (8): FILE, fs, path, schema, toAppUrl(), toMigrationUrl(), { z }, isOnPc()

### Community 73 - "createTestGateway"
Cohesion: 0.31
Nodes (5): createTestGateway(), findResult(), getPage(), getStatus(), { randomUUID }

### Community 74 - "staffTrip.routes.js"
Cohesion: 0.33
Nodes (6): createStaffTripController(), express, tripCancelSchema, tripIdSchema, tripSearchSchema, { z }

### Community 75 - "stopServer.js"
Cohesion: 0.25
Nodes (4): createStopServer(), http, { once }, { Server }

### Community 76 - "seatUpdates.js"
Cohesion: 0.36
Nodes (5): roomOf(), { Server }, startSeatUpdates(), sendViewers(), userRoomOf()

### Community 77 - "sessionCookie.js"
Cohesion: 0.39
Nodes (4): clearSession(), COOKIE_OPTIONS, readRefreshToken(), sendSession()

### Community 78 - "seatUpdates.test.js"
Cohesion: 0.29
Nodes (7): createAccessToken(), http, { io: connect }, { once }, openPage(), request, createToken()

### Community 79 - "counter.test.jsx"
Cohesion: 0.32
Nodes (7): CUSTOMER, find(), openAsStaff(), openSeats(), PROOF, STAFF, TICKET

### Community 80 - "HolidayTrainsPage.test.jsx"
Cohesion: 0.25
Nodes (3): EID, ORGANIZER, TURNA

### Community 81 - "trains.test.jsx"
Cohesion: 0.29
Nodes (5): openSearch(), openTrains(), SUBARNA, TIMETABLE, TURNA

### Community 82 - "tte.test.jsx"
Cohesion: 0.25
Nodes (6): POSITION, SALMA, SEATS, STANDING, TRIP, TTE

### Community 83 - "bookingStateMachine.test.js"
Cohesion: 0.33
Nodes (5): assertCanMove(), ALLOWED, { BookingStatus }, isAllowed(), STATUSES

### Community 84 - "lockStore.test.js"
Cohesion: 0.33
Nodes (3): createRedisLockStore(), crypto, { once }

### Community 85 - "deployment.test.js"
Cohesion: 0.29
Nodes (4): fs, path, ROOT, { spawnSync }

### Community 86 - "holdWait.test.js"
Cohesion: 0.48
Nodes (6): at(), NOON, paid(), released(), unpaid(), waitAfter()

### Community 88 - "recentSearch.repository.js"
Cohesion: 0.40
Nodes (5): deleteOldSearches(), findNewestSearches(), saveSearch(), list(), save()

### Community 89 - "fakeVercel.js"
Cohesion: 0.53
Nodes (4): createFakeVercel(), express, fill(), passOn()

### Community 91 - "SearchForm.test.jsx"
Cohesion: 0.47
Nodes (4): classField(), classNames(), ROUTE, search()

### Community 92 - "TripsPage.test.jsx"
Cohesion: 0.33
Nodes (3): ADMIN, CANCELLED, TRIP

### Community 93 - "emailLog.repository.js"
Cohesion: 0.40
Nodes (4): save(), findEmails(), insertEmail(), listEmails()

### Community 95 - "clientIp.js"
Cohesion: 0.50
Nodes (4): createClientIp(), { createHash, timingSafeEqual }, { isIP }, toHash()

### Community 99 - "ProfilePage.test.jsx"
Cohesion: 0.83
Nodes (3): openProfile(), requestChange(), section()

## Knowledge Gaps
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createServices()` connect `container.js` to `toServiceDate`, `runLoadTest.js`, `business.js`, `holidayTrain.service.js`, `ticketCounter.repository.js`, `booking.repository.js`, `createPaymentService`, `booking.service.js`, `ConflictError`, `tte.service.js`, `testApp.js`, `createSeatUpgradeService`, `messages.js`, `server.js`, `add`, `createAuthService`, `windowStore.test.js`, `allRoutes.test.js`, `oneTimeCode.service.js`, `createProfileService`, `health.test.js`, `UnauthorizedError`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._
- **Are the 22 inferred relationships involving `authorizedRequest()` (e.g. with `PagedList()` and `BookingPage()`) actually correct?**
  _`authorizedRequest()` has 22 INFERRED edges - model-reasoned connections that need verification._
- **Should `toServiceDate` be split into smaller, more focused modules?**
  _Cohesion score 0.05617283950617284 - nodes in this community are weakly interconnected._
- **Why does `refreshSession()` connect `authorizedRequest` to `TextField`, `HoldPanel.jsx`, `AppRoutes.jsx`, `SeatPage.jsx`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Should `container.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08461538461538462 - nodes in this community are weakly interconnected._
- **Why does `authorizedRequest()` connect `authorizedRequest` to `LoadState`, `TextField`, `dates.js`, `formatFare`, `PageHeading`, `SeatPage.jsx`, `HoldPanel.jsx`, `ExtraCoachesPage.jsx`, `TrainPage.jsx`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `LoadState` be split into smaller, more focused modules?**
  _Cohesion score 0.10813492063492064 - nodes in this community are weakly interconnected._