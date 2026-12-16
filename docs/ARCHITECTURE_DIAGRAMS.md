# Architecture diagrams

> Companion to `docs/ARCHITECTURE.md` (PROPOSED, 2026-12-11). Diagrams are written in Mermaid, so GitHub draws them and they live next to the code.
> These diagrams explain the design. They do **not** replace Graphify for R17 (BR-34).

## 1. System context

```mermaid
flowchart LR
  subgraph Client["User's browser"]
    FE["React app (Vite, Tailwind, React Router)"]
  end

  subgraph Vercel["Vercel"]
    STATIC["Static frontend files"]
    RW["Rewrite /api/* to Render (same-origin cookies)"]
  end

  subgraph Render["Render: Node.js + Express"]
    API["REST API /api"]
    WS["Socket.IO server"]
    JOBS["node-cron jobs"]
  end

  DB[("PostgreSQL on Supabase<br/>source of truth")]
  REDIS[("Redis: Upstash<br/>cache, rate limits, first-gate lock")]
  PAY["SSLCommerz and shurjoPay sandboxes"]
  MAIL["SMTP: Ethereal (dev) / Brevo (demo)"]

  FE --> STATIC
  FE -->|"HTTPS fetch + refresh cookie"| RW --> API
  FE <-->|"websocket, access token in handshake"| WS
  API --> DB
  JOBS --> DB
  API --> REDIS
  API -->|"create session, validate, query"| PAY
  PAY -->|"IPN webhook + browser redirect"| API
  JOBS -->|"send due emails"| MAIL
```

## 2. Backend layers

```mermaid
flowchart TB
  REQ["HTTP request"] --> ROUTE["Route<br/>URL + middleware list"]
  ROUTE --> MW["Middleware chain<br/>auth → requireRole → rateLimit → validate(Zod) → idempotency"]
  MW --> CTRL["Controller<br/>reads req, calls ONE service, sends res"]
  CTRL --> SVC["Service<br/>business rules + prisma.$transaction"]
  SVC --> DOM["domain/ (pure)<br/>fare, segments, quota, refundPolicy,<br/>stateMachine, salesWindow, seatLayouts"]
  SVC --> REPO["Repository<br/>Prisma + $queryRaw FOR UPDATE"]
  SVC --> ADP["Adapters<br/>payment, email, SMS, refund settlement"]
  SVC -->|"after commit"| BUS["Event bus"]
  BUS --> RT["Socket.IO rooms"]
  BUS --> NOTE["Notification rows"]
  REPO --> DB[("PostgreSQL<br/>UNIQUE + CHECK + row locks")]
  CTRL -.->|"errors"| ERR["errorHandler<br/>{ error: { code, message } }"]
  JOB["node-cron job"] --> SVC
```

## 3. Sequence: holding seats (the double-booking guard)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant C as BookingController
  participant S as BookingService
  participant D as domain (pure)
  participant R as Redis
  participant Rep as Repositories
  participant DB as PostgreSQL

  B->>C: POST /api/bookings (trip, class, from, to, seats)
  Note over C: auth, requireVerified, rate limit, Zod already passed
  C->>S: hold(userId, input)
  S->>D: findJourney, getSalesPhase, calculateQuotas, calculateFare
  D-->>S: segments, phase, quota, fare (no DB, no clock inside)
  S->>R: lock all seats and segments for 5 s (goes on if Redis is down)
  alt somebody else has a lock
    S-->>C: ConflictError SEAT_TAKEN
  end
  S->>DB: end holds that are over (own transactions)
  S->>DB: BEGIN
  S->>Rep: lockUser, hasHoldOnOtherTrip
  Rep->>DB: SELECT ... FROM "User" ... FOR UPDATE
  S->>Rep: lockCoaches
  Rep->>DB: SELECT ... FROM "Coach" ... ORDER BY id FOR UPDATE
  S->>Rep: findTakenSeats
  alt a seat is taken on one of the segments
    S-->>C: ConflictError SEAT_TAKEN (rollback)
  end
  S->>Rep: addTickets (at most 4 for each NID and day)
  opt more than 48 hours before departure
    S->>Rep: takeQuota (at most the quota of the station)
  end
  S->>Rep: insertBooking (HELD, expiresAt = now + 8 min) with seats and segments
  Rep->>DB: INSERT (PRIMARY KEY coach, seat, segment = final guard)
  S->>DB: COMMIT
  S->>R: unlock (only our token)
  S-->>C: booking with expiresAt
  C-->>B: 201 Created
```

### After the hold: live updates (R13)

```mermaid
sequenceDiagram
  autonumber
  participant S as BookingService
  participant E as Event bus
  participant T as Hold timers
  participant IO as Socket.IO (room trip:7)
  participant P as Seat pages of other users

  Note over S: after COMMIT
  S->>E: seats.changed (trip 7)
  E->>IO: send to the room
  IO->>P: "seats.changed" (no seat, no name)
  P->>P: GET /api/trips/7/seat-map, at most once per second
  S->>E: hold.saved (trip 7, end)
  E->>T: start a timer
  Note over T: 0.1 s after the end
  T->>S: expireOverdue (trip 7)
  S->>E: seats.changed (trip 7)
```

## 4. Sequence: payment

The user chooses the payment company: SSLCommerz, shurjoPay, or in development our own test page. The picture is the same for all.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant API as Booking API
  participant P as PaymentService
  participant G as Payment company
  participant DB as PostgreSQL

  B->>API: POST /api/bookings/:id/payments (Idempotency-Key, provider)
  API->>P: start(userId, bookingId, key, provider)
  P->>DB: lock booking, HELD → PENDING_PAYMENT, save Payment(tranId, provider)
  P->>G: createSession(payment)
  G-->>P: address of the payment page, number of the company
  P-->>B: { paymentUrl }
  B->>G: pays on the payment page (closes 1 minute before the end)
  G->>P: message, or the browser comes back → settle(tranId)
  P->>G: findResult(tranId)
  G-->>P: result, tranId, amount, currency
  alt paid, and everything is the same as in our Payment
    P->>DB: lock booking → CONFIRMED, or a full refund
  else failed or cancelled
    P->>DB: PENDING_PAYMENT → HELD while time remains (BR-15)
  else no result yet
    Note over P: nothing changes
  end
  G-->>B: back to the page of the booking
  Note over P,G: The job calls settle(tranId) every minute for all open payments
```

## 5. Data model (main entities)

```mermaid
erDiagram
  STATION ||--o{ TRAIN_STOP : "is a stop in"
  TRAIN ||--o{ TRAIN_STOP : "has ordered"
  TRAIN ||--o{ TRIP : "runs as"
  TRAIN ||--o| TRAIN_RATING : "has"
  TRIP ||--o{ COACH : "has"
  TRIP ||--o{ QUOTA_ALLOCATION : "splits seats into"
  COACH ||--o{ STANDING_COUNT : "counts standing per segment"
  USER ||--o{ BOOKING : "makes (online)"
  USER ||--o{ REFRESH_TOKEN : "has"
  TRIP ||--o{ BOOKING : "is booked in"
  BOOKING ||--|{ BOOKING_SEAT : "contains tickets"
  BOOKING_SEAT ||--o{ SEAT_RESERVATION : "occupies segments"
  COACH ||--o{ SEAT_RESERVATION : "seat in"
  BOOKING ||--o{ PAYMENT : "paid by"
  PAYMENT ||--o| REFUND : "may go back as"
  BOOKING ||--o{ EMAIL_OUTBOX : "sends"
  BOOKING ||--o| FEEDBACK : "rated by"
  USER ||--o{ EMAIL_LOG : "was sent"

  TRIP {
    int id PK
    int trainId FK
    date serviceDate "unique with trainId"
    timestamptz departureAt
    bool specialOccasion
    timestamptz cancelledAt "by the railway"
    string cancelReason
    int cancelledById FK
    int currentStopIndex
  }
  COACH {
    int id PK
    int tripId FK
    string class
    string code "KA, KHA..."
    bool isExtra
  }
  BOOKING {
    int id PK
    int userId FK "null for counter"
    string channel "ONLINE or COUNTER"
    string customerNid
    string status
    date purchaseDate "Asia/Dhaka"
    timestamptz expiresAt
    int fromStopIndex
    int toStopIndex
    timestamptz arrivalAt
    string pnr "unique, random, only when paid"
  }
  BOOKING_SEAT {
    int id PK
    int bookingId FK
    int coachId FK
    int seatNumber "null if standing"
    bool isStanding
    int basePaisa
    int surchargePaisa
    int serviceChargePaisa
  }
  SEAT_RESERVATION {
    int tripId "UNIQUE(trip, coach, seat, segment)"
    int coachId
    int seatNumber
    int segmentIndex
    int bookingSeatId FK
  }
  REFUND {
    int id PK
    int paymentId "UNIQUE: one per payment"
    string reason "CANCELLED_BY_USER, SECOND_PAYMENT, ..."
    int amountPaisa
    int deductionPaisa
    string status "PENDING or PAID"
    timestamptz paidAt "only when PAID"
  }
  EMAIL_OUTBOX {
    int id PK
    int bookingId "UNIQUE(bookingId, type)"
    string type
    timestamptz sendAfter
    string status "PENDING, SENT, FAILED, CANCELLED"
    int attempts
  }
  EMAIL_LOG {
    int id PK
    int userId FK
    string toEmail
    string subject
    string text "codes are hidden"
    string status "SENT or FAILED"
    timestamptz createdAt
  }
  FEEDBACK {
    int id PK
    int bookingId "UNIQUE: one per booking"
    int stars "CHECK 1..5, or empty"
    string review "only for the admin"
    string complaint "only for the admin"
    timestamptz createdAt
  }
  TRAIN_RATING {
    int trainId PK
    int starsSum
    int ratingCount
  }
  DAILY_TICKET_COUNT {
    string nid PK
    date purchaseDate PK
    int count "CHECK 0..4"
  }
  QUOTA_ALLOCATION {
    int tripId
    string class
    int boardingStopIndex
    int total
    int used "CHECK used <= total"
  }
  STANDING_COUNT {
    int coachId
    int segmentIndex
    int used "CHECK 0..5"
  }
```

`DAILY_TICKET_COUNT` is keyed by NID (not user id) because counter customers have no account and the limit is shared between counter and online tickets (BR-08, U10).

## 6. Segments: why one seat can be sold twice without overlap

```
Stops:      0 CGP ──── 1 Feni ──── 2 Laksam ──── 3 Cumilla ──── 4 DAC
Segments:        s0          s1            s2             s3

Seat KA-12 reservation rows (UNIQUE trip+coach+seat+segment):
  Booking A  CGP → Laksam    s0  s1
  Booking B  Laksam → DAC              s2  s3     ✔ no shared segment, both allowed (after the 48 h open pool, BR-20)
  Booking C  Feni → Cumilla      s1  s2           ✘ insert of (KA-12, s1) collides with A → 409
```

## 7. Booking states

```mermaid
stateDiagram-v2
  [*] --> HELD: hold seats (8 min)
  HELD --> PENDING_PAYMENT: start payment (once 2 min more)
  HELD --> EXPIRED: deadline passed
  HELD --> CANCELLED: user releases hold
  PENDING_PAYMENT --> CONFIRMED: validated success
  PENDING_PAYMENT --> HELD: gateway fail or cancel, time remains (BR-15)
  PENDING_PAYMENT --> EXPIRED: deadline passed
  PENDING_PAYMENT --> CANCELLED: user cancels
  EXPIRED --> CONFIRMED: late success AND seats still free (BR-15)
  CONFIRMED --> CANCELLED: refund flow, railway cancellation, or late-payment conflict
  EXPIRED --> [*]
  CANCELLED --> [*]
```

Seat reservation rows and counters exist only in HELD, PENDING_PAYMENT and CONFIRMED. Every arrow runs through `transition()` of `bookingLifecycle.service.js` in one transaction.

## 8. CI/CD

```mermaid
flowchart LR
  DEV["feature/name branch"] -->|push| CI1["ci.yml"]
  DEV -->|"PR to dev (Sakib approves merge)"| CI2["ci.yml + e2e.yml"]
  CI2 --> DEVB["dev"]
  DEVB -->|"PR to main (Sakib approves)"| CI3["ci.yml + e2e.yml"]
  CI3 --> MAIN["main"]
  MAIN --> DEP["deploy.yml (only after green CI)"]
  DEP --> RH["Render deploy hook<br/>build + prisma migrate deploy"]
  DEP --> VH["Vercel deploy hook"]

  subgraph CIJOBS["ci.yml jobs"]
    BE["backend: lint, prettier, prisma migrate on Postgres service, Jest + coverage"]
    FEJ["frontend: lint, RTL tests, vite build"]
  end
  CI1 -.-> CIJOBS
```
