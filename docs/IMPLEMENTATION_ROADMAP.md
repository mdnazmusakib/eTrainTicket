# Proposed Implementation Roadmap

> **Status:** APPROVED by Sakib on 2026-12-11 together with the audit. Business rules: `docs/BUSINESS_RULES.md`. **Coding started on 2026-12-12.** P0 to P8 are complete, and P9 is in its last part (2026-12-17). All business questions (Q-01 to Q-50, U1 to U10) are answered.
> **Audit date:** 2026-12-11
> Every task below follows the CLAUDE.md task loop: plan → beginner version → snapshot → industrial version → explanation → your check → commit after approval. Every feature lives on its own `feature/<name>` branch from `dev` (CLAUDE.md section 7).

## Why this order?

1. **Foundations first** (tooling, CI, database), because every later feature needs them.
2. **Read-only features before money features.** Search and train info are safe to learn on; booking and payment are where concurrency and money bugs live.
3. **The riskiest logic gets built early and tested hardest**: segment reservations, holds and the booking state machine (P4) come before payment (P5) and refunds (P7).
4. **Staff portals come late** because they reuse the user booking flow.
5. **Hardening last**, but CI runs from day one.

## Phase overview

| Phase | Name | Main R-numbers | Approved rules used | Open details to answer first | Exit criteria |
|---|---|---|---|---|---|
| P0 | Project foundation | R16 (setup), R28.5, R29, R30 | BR-48, BR-49 | none | Backend + frontend skeletons run; lint, Prettier, Jest, RTL, Playwright run with one sample test each; CI runs lint + build + tests + coverage on push/PR; `docs/learn/` excluded; README, ARCHITECTURE, LEARNING_LOG skeletons exist (BUSINESS_RULES already exists). |
| P1 | Database and reference data | R2.1, R2.2, R2.4, R6, R24, R27 | BR-10, BR-13, BR-16, BR-42, BR-45, BR-46 | none (U6 answered: door/washroom gaps at both ends) | Prisma schema + migrations for stations, trains, stops, trips, coaches, seats; idempotent, Zod-validated seed of 225 stations + 122 trains; night-train flag per BR-16; seat-layout config for all 8 classes with unit tests proving the totals (18, 22, 33, 33, 54, 60, 56, 55) and the document's row counts (S_CHAIR and SNIGDHA 16 rows); trip generation gives the BR-42 composition (night 21 coaches / 1,021 seats, day 19 / 981). |
| P2 | Users, authentication, roles | R1.1 to R1.7, R15 (auth endpoints), R21.1, R21.2 | BR-01 to BR-05, BR-28 (Ethereal), BR-32, BR-36 | none | Register, verify (email real, SMS simulated), login with 15-min JWT + refresh cookie, built-in admin, one role per user, protected API and React routes, profile and password change; API tests for 400/401/403/409/429. |
| P3 | Trips, search, train info, fares | R2.5 to R2.8, R6.3, R7 (rules as pure functions), R9, R14 (first caches), R18, R20 | BR-12, BR-17 to BR-19, BR-23, BR-24, BR-30, BR-35 | none (U2 answered) | Search A → B with intermediate matching and segment fares; previous/next day, modify search, last 5 recent searches; train timetable page; fare calculator unit-tested with the exact BR-23 rates (for example train 701 CGP → DAC SHOVAN = 371 BDT) and the 50% standing price taken before the service charge (same journey standing = 196 BDT); quota calculator unit-tested with a fake clock. |
| P4 | Seat map, hold, booking lifecycle, concurrency | R3, R4, R5, R7 (enforced in booking), R8.1 to R8.3, R13, R26 | BR-08, BR-09, BR-11, BR-20, BR-25, BR-29, BR-31, BR-37, BR-44 | none (U1 answered: purchase date) | Seat map with 4 colours and live updates (Socket.IO); 8-minute hold, 2 more minutes for the payment; **4 tickets per user per purchase day across all trains, shared with counter tickets by NID**, counting HELD + PENDING_PAYMENT + CONFIRMED + standing, proven by a concurrency test across two different trains; state machine; DB constraint on trip + seat + segment; concurrency tests prove exactly one winner. |
| P5 | Payment | R10, R5 (payment transitions) | BR-09, BR-15 | none | SSLCommerz and shurjoPay sandbox payment, the user chooses (Sakib, 2026-12-15); idempotency keys; validated webhook + polling; expired holds auto-released; late-success and fail/cancel rules of BR-15; tests for duplicate/replayed callbacks. |
| P6 | Tickets, verification, emails, ratings | R11, R19, R21.3 | BR-26, BR-27, BR-28, BR-37 | none | Ticket with PNR and QR, verification for logged-in roles with masked data; purchase email; feedback email exactly 1 hour after the passenger's scheduled arrival (fake-clock test); feedback form; ADMIN feedback view; public per-train rating (1–5 stars) showing average + number of ratings on search results and train info pages, updating after each new rating; purchase history (upcoming/past). |
| P7 | Cancellation and refunds | R22, R21.4 | BR-14, BR-38 to BR-41, BR-43 | none | Refund slabs unit-tested at every boundary with a fake clock (boundary = cheaper slab); OTP-confirmed cancellation (simulated SMS); seats released in the same transaction; service charge never refunded; Eid rule via `specialOccasion`; railway-initiated 100% refund; simulated settlement. |
| P8 | Staff portals and standing tickets | R1.8 to R1.12, R2.3, R8.4 to R8.6, R12, R25 | BR-05 to BR-07, BR-10, BR-21 to BR-23, BR-39, BR-40, BR-43 | **Standing tickets changed on 2026-12-15: 3 details to confirm** (BUSINESS_RULES.md, section 4) | Organizer one-off trains and extra coaches with surcharge; counter sales (cash, limit per NID, standing at 50% of SHOVAN fare) and counter refunds; TTE portal with live availability, masked passenger check, simulated "train arrived" button; standing tickets (5 per SHOVAN coach per segment, counted in the daily limit) and upgrade offers with concurrency tests. |
| P9 | Hardening and delivery | R14, R15 (all endpoints), R16.5, R16.6, R17, R28.6, R29.4, R29.5 | BR-30 to BR-34, BR-47 to BR-49 | none (U5, U7, U8 answered) | Rate limits everywhere needed; caches reviewed; k6 load test results recorded; full Playwright E2E suite; CD deploys to Vercel + Render on merge to `main`; final README (badge, live URLs, fictional demo credentials) and ARCHITECTURE (diagram, patterns with reasons); R17 delivered with the confirmed Graphify tool. |

### P9 in 5 parts (2026-12-17)

| Part | What | Requirements | Status |
|---|---|---|---|
| 1 | Safe for the internet: real visitor address, logs without personal data, strict settings, clean stop, page files, no real emails | R15.2, DB5 | Merged into `dev` (2026-12-16). DB5 and R15.2 are done (2026-12-17) |
| 2 | Load test with k6, security test of the whole app | R16.5, R2.6 | **Done**, merged into `dev` (2026-12-17) |
| 3 | Online database (Supabase) and Redis (Upstash), backups, PostgreSQL update on the PC | DB2, DB3, DB4, DB6, DB7 | **Done** (2026-12-17, confirmed by Sakib). Supabase and Upstash are in Singapore |
| 4 | Automatic deployment (Render, Vercel), live website, one real sandbox payment | R28.6, R29.2, R10.1, R10.4, R15.2 | Online since 2026-12-17: <https://etrain-demo.vercel.app>. R28.6, R29.2 and R15.2 are done (confirmed by Sakib). R10.1 and R10.4 wait for one more try with SSLCommerz |
| 5 | Graphify, README, last full test and review | R17, R16, R23, R28, R29, R30 | In progress (2026-12-17): built, waits for the full test on GitHub and the check by Sakib |

Parts 3 and 4 have no email work any more (Sakib, 2026-12-16). Each part needs an own approval.

Cross-cutting in every phase: R23 / R28.1 to R28.3 (layers, SOLID, justified patterns), R16 (tests for each task), R29.3 (Conventional Commits), docs updates (CLAUDE.md section 9).

## Proposed first tasks (small, one concept each)

These are suggestions only. Each one still gets its own plan and your approval before any code.

| # | Phase | Task | Covers |
|---|---|---|---|
| 1 | P0 | Create the backend folder with Express "health" route and Jest + Supertest test | R28.1, R16.3 |
| 2 | P0 | Add ESLint + Prettier, exclude `docs/learn/` | R28, CLAUDE.md §2 |
| 3 | P0 | Create the React (Vite) frontend skeleton with one RTL test | R16 |
| 4 | P0 | First GitHub Actions CI workflow: lint + test + coverage | R28.5 |
| 5 | P0 | Docs skeletons: README, ARCHITECTURE, LEARNING_LOG (BUSINESS_RULES already exists) | R29.4, R29.5 |
| 6 | P1 | Prisma schema: Station + Train + TrainStop, first migration | R2.1 |
| 7 | P1 | Zod-validated, idempotent seed for stations and trains | R2.1 |
| 8 | P1 | Seat-layout config + Factory that builds seats per class (grids in BR-45) | R27, R2.4 |
| 9 | P1 | Trip generation from templates (off-day rule) | R2.2 |
| 10 | P1 | Coach composition per trip: BR-42 default counts + night-train berth rule (BR-16) | R6.2, R24 |

## Dependency picture

```mermaid
flowchart LR
  P0[P0 Foundation] --> P1[P1 Data]
  P1 --> P2[P2 Auth and roles]
  P1 --> P3[P3 Search and fares]
  P2 --> P4[P4 Seats, holds, lifecycle]
  P3 --> P4
  P4 --> P5[P5 Payment]
  P5 --> P6[P6 Tickets and emails]
  P5 --> P7[P7 Refunds]
  P6 --> P8[P8 Staff portals and standing]
  P7 --> P8
  P8 --> P9[P9 Hardening and CD]
```

## Technology choices (CLAUDE.md section 2)

The choices below were approved with the business rules on 2026-12-11. Each one is still added only inside an approved task, with an explanation first. Items marked "still needs approval" were not decided.

| Technology | Needed for | Phase | Status |
|---|---|---|---|
| Nodemailer + Ethereal (only on a PC, optional) | R1.3, R11 | P2 | Approved (BR-28). No Brevo and no Gmail any more: the app never sends real emails (Sakib, 2026-12-16) |
| Socket.IO | R13, R8.6 | P4 | Approved (BR-29): `socket.io` and `socket.io-client` 4.8.4, added 2026-12-15 |
| node-cron | R3.4, R10.5, R11.2 | P4 | Approved (BR-37) |
| Redis client library (own `SET NX PX` lock, no `redlock`) | R14, R15, R3.3 | P2 | Approved (BR-31): `redis`, added 2026-12-14 for the rate limits |
| SSLCommerz SDK or plain HTTP calls | R10 | P5 | **Plain HTTP** with the built-in `fetch`, no package (approved 2026-12-15) |
| QR code library | R19 | P6 | **`qrcode.react` 4.2.0** for the website (approved 2026-12-15) |
| k6 | R16.5 | P9 | Approved (BR-33) |
| Vercel, Render, Supabase, Upstash | R28.6 | P9 | Approved (BR-47) |
| Docker (only the PostgreSQL and Redis containers in CI) | R16.2, R15 | P1/P2 | Not on the PC: Redis is on Upstash (BR-31, 2026-12-14) |
| Graphify | R17 | P9 | Selected (BR-34): `safishamsi/graphify`; install still needs approval in its task |

## What is needed from Sakib now

1. No business question is open. New answers are recorded in `docs/BUSINESS_RULES.md`, section 4.
2. Each task still gets its own plan and your approval before any code.
