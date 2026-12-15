# Open Questions, Risks and External Dependencies

> **Status:** ANSWERED on 2026-12-11. Sakib approved every recommendation, except six questions where he gave his own decision (Q-08, Q-23, Q-27, Q-34, Q-42, Q-45, marked 🟦). Q-49 and Q-50 were answered in the follow-up on 2026-12-11. The binding rules are in `docs/BUSINESS_RULES.md`; this file keeps the history of options and reasons.
> Each question has: **type** (Ambiguous, Contradiction, Missing rule), the related R-numbers, the options with trade-offs, and my **recommendation**. The final answer goes into `docs/BUSINESS_RULES.md` (date, options, choice, reason) once Sakib decides.
> **Audit date:** 2026-12-11

## How to answer (history)

Reply with the question number and your choice, for example "Q-09: B" or "Q-09: 15 minutes". You can answer in groups. Questions marked **(blocks P2/P3/...)** must be answered before that phase starts.

---

## A. Users, roles and portals

**Q-01 · Missing rule · R1.3 · (blocks P2)** Which verification channel do we build?
- A) Email OTP/link only. Free and easy to test; needs an email provider (Q-28).
- B) SMS OTP only (for example Firebase phone auth). Closer to real life, but needs a real phone and a Firebase project, and SMS has limits and costs.
- C) Email for real + SMS **simulated** (the OTP is logged or shown in a dev inbox).
- **Recommendation: C.** Email gives a real integration to learn; a simulated SMS adapter keeps the cancellation OTP (R22) working without cost.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-02 · Missing rule · R1.3** What can an unverified user do?
- A) Nothing except verify. B) Log in and search, but not book. C) Everything.
- **Recommendation: B.**
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-03 · Missing rule · R1.1** Input formats. Phone: Bangladesh format `01XXXXXXXXX` (11 digits)? NID: 10, 13 or 17 digits? Password rules (minimum length)?
- **Recommendation:** phone `^01[3-9]\d{8}$`, NID exactly 10, 13 or 17 digits, password at least 8 characters. All test data must be fictional.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-04 · Missing rule · R1.4, R21.2** Session design.
- A) One access JWT (for example 1 day), no refresh. Simplest.
- B) Short access JWT (15 min) + refresh token in an httpOnly cookie, revoked on password change. Industry standard, more work.
- **Recommendation: B**, built step by step (beginner version first).
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-05 · Ambiguous · R1.6, R1.8** Can one user hold several roles (for example ORGANIZER and TTE)? Can staff also buy tickets as normal passengers? Can ADMIN use every portal?
- A) One role per user. B) Many roles per user.
- **Recommendation: A** (one role, plus every role can also do the normal USER actions). Simpler checks and tests.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-06 · Missing rule · R1.9** Counter sales:
- How does a counter customer pay? (cash, recorded as `CASH`, no gateway?)
- Does the 4-ticket limit apply to counter sales, and keyed by what (customer NID or phone)?
- Must the customer have an account?
- **Recommendation:** cash recorded without a gateway; limit applies per customer NID; no account required.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-07 · Ambiguous · R1.12, R8** What is an "on-board ticket upgrade" processed by the TTE?
- A) Only standing → seat (same as R8B, done by the TTE manually).
- B) Also class upgrades (for example SHOVAN → SNIGDHA), paying the difference.
- **Recommendation: A** first; B later only if you want it.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## B. Trains, trips and search

**Q-10 · Contradiction · R2.3 vs data** The document says organizers "schedule new trains" with date-time. We also have 122 ready-made train templates with weekly off days.
- A) Seeded templates create daily trips automatically; organizers can also create one-off special trains.
- B) Nothing is automatic; organizers create every trip by hand.
- **Recommendation: A.**
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-12 · Ambiguous · R2.8** "Journey date-time" in search: date only, or date plus a time-of-day filter?
- **Recommendation:** date only, results sorted by departure time.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-13 · Missing rule · R2.2, R7.1** How far ahead are trips generated, and when? (for example always keep the next 11 days generated by a daily job)
- **Recommendation:** keep the next 11 days generated; a daily job adds the new day (scheduler: Q-37).
- 🔁 **CHANGED (Sakib, 2026-12-15):** 12 days, so a new day exists before its sale opens (BR-13).
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-16 · Missing rule · R6.2, R24.2** What makes a train a "night train"?
- A) Any train with a `+1` time (crosses midnight): 29 trains.
- B) Departs from origin between 20:00 and 05:00: 27 trains.
- C) A or B.
- D) A manual `isNight` flag per train, set by the organizer.
- **Recommendation: C**, stored as a computed flag that the organizer can override.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-25 · Missing rule · R3, R4** Can one booking contain seats in different coaches or classes? Must each seat have its own passenger name / NID?
- **Recommendation:** one booking = one trip + one class, seats may be in different coaches of that class; the buyer's details are used for all seats (as in the screenshots' flow).
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-14 · Missing rule · R22.9** The refund rules mention "passenger name/NID on an issued ticket". Do we store passenger details per seat?
- **Recommendation:** no; the ticket carries the account holder's name and NID (linked to Q-25).
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## C. Holds, limits and lifecycle

**Q-08 · Ambiguous · R4** "One user can book at most 4 tickets." Scope?
- A) Per booking (the screenshots say "Maximum 4 seats can be booked at a time").
- B) Per user per trip (train + date), across all bookings (CLAUDE.md proposal).
- C) Per user per day across all trains.
- Also: do held / pending seats count (recommended yes), do standing tickets count?
- **Recommendation: B**, counting HELD + PENDING_PAYMENT + CONFIRMED, standing tickets included.
- 🟦 **SAKIB'S DECISION (custom, 2026-12-11): option C.** Maximum 4 tickets **per user per day across all trains**. Counted statuses: `HELD`, `PENDING_PAYMENT`, `CONFIRMED`. Standing tickets count toward the limit. Follow-up 2026-12-11: "day" = purchase date (U1); the limit is shared between counter and online tickets by NID (U10).

**Q-09 · Missing rule · R3.2, R10.2** Hold duration, and how it relates to the payment page.
- Example: 10 minutes to choose and start payment, extended to 15 minutes once the gateway session starts.
- **Recommendation:** one total limit of 15 minutes from the first hold, stored in config.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.
- 🔁 **CHANGED (Sakib, 2026-12-15):** 8 minutes, and starting the payment adds 2 minutes to the time that is left, once (BR-09).

**Q-11 · Missing rule · R5** Lifecycle after a confirmed ticket is cancelled: add `REFUND_PENDING` and `REFUNDED` states (the architecture skill lists `refunded`), or keep refund status in a separate `Refund` table?
- **Recommendation:** booking becomes `CANCELLED`; refund progress lives in the `Refund` table. Keeps the booking state machine small.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-15 · Missing rule · R5.5, R10.7** Edge cases:
- A payment success arrives after the hold expired. If the seat is still free → confirm? If taken → automatic refund?
- A gateway "fail" or "cancel": booking goes to CANCELLED, or back to HELD so the user can retry?
- **Recommendation:** late success → confirm if seats still free, otherwise mark for automatic full refund; fail/cancel → back to HELD while the hold time remains.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## D. Quota rules (R7) and segment reuse (R8)

**Q-17 · Ambiguous · R7.1, R7.6** Exact window moments (Asia/Dhaka time):
- Sales open "10 days prior": at 00:00 of day D-10, or 10 × 24 h before the departure time?
- Open pool "exactly 48 hours before departure": departure from the train's origin, or from the passenger's boarding station? The document also says "Day 10 to Day 2", which can mean calendar days.
- **Recommendation:** both counted from the train's departure time at its origin: open = departure − 10 days, pool = departure − 48 h.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md. **Changed on 2026-12-15:** the sale opens at 00:00 of the day (BR-17).

**Q-18 · Missing rule · R7.3** Quota formula details:
- Quota share = station's distance to terminal ÷ sum of all eligible stations' distances to terminal?
- Per coach, per class or per train? How are remainders rounded?
- Are quotas a list of specific seats or just a count?
- **Recommendation:** per class, share proportional to distance-to-terminal, floor rounding, remainder to the origin station; quotas as counts (not fixed seats).
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-19 · Ambiguous · R7.4** Cutoff "60% to 70%". Which exact value?
- **Recommendation:** 65% (CLAUDE.md proposal), in config.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-20 · Contradiction · R7.5 vs R8.2** During the advance window only journeys ending at the final destination are allowed. But R8 says after a Chattogram → Laksam booking, Laksam → Dhaka is free for someone else. Chattogram → Laksam does not end at the destination, so it cannot be booked in the advance window anyway. So:
- A) Segment reuse (R8A) only happens after the 48-hour open pool. Consistent with R7.
- B) Allow some partial bookings in the advance window too. Breaks R7.5.
- **Recommendation: A.**
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-21 · Contradiction · R8.4 vs R12** R8 says standing tickets are sold "once regular seats are exhausted". R12 says only SHOVAN coaches have standing tickets, 5 per coach.
- When are seats "exhausted": all classes on the train, or only SHOVAN seats for that segment?
- Is the 5 standing limit per coach for the whole trip, or per segment?
- **Recommendation:** when SHOVAN seats are sold out for the passenger's segment; limit 5 per coach per segment.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-22 · Missing rule · R8.6** Standing → seat upgrade:
- Who gets the offer first (first standing ticket bought? everyone at once, first to accept wins?)
- How long is the offer valid? Is there a price difference (SHOVAN standing vs SHOVAN seat)?
- Which channel (SMS simulated, in-app notification)?
- **Recommendation:** everyone at once, first to accept wins (DB lock), 5-minute validity, no extra charge, in-app notification + simulated SMS.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## E. Fares

**Q-23 · Missing rule · R9.1 · (blocks P3)** Per-km rate for each of the 8 classes is not in the document.
- **Recommendation:** you give a table (for example SHOVAN 0.4 BDT/km ... AC_B 2.5 BDT/km), stored in config. I will not invent the numbers.
- 🟦 **SAKIB'S DECISION (custom, 2026-12-11).** Rates per km (BDT): `AC_B 5.75, AC_S 3.85, SNIGDHA 3.20, F_BERTH 3.35, F_SEAT 2.25, F_CHAIR 2.05, S_CHAIR 1.65, SHOVAN 1.35`. Exactly these values; no other rates. **Standing ticket price = exactly 50% of the SHOVAN seat fare**, used the same way in fare calculation, booking, counter sales and tests. Follow-up 2026-12-11: the 50% is taken before the service charge (U2). Upgrade from standing to seat is free (U3, option A).

**Q-24 · Ambiguous · R9.2, R9.3** Fare details:
- "Total route distance" = the train's full route (origin → terminal)? The document's example uses 300 km for Chattogram → Dhaka, but the data says 260 km for train 701.
- Does the 60% floor also apply to standing tickets and counter tickets?
- Order: (billable km × rate) → + extra-coach surcharge → + BDT 20 service charge? Rounding to whole taka?
- Note: with a 60% floor, a 10 km ticket costs the same as a 60% ticket. That is intended by the document (anti-cannibalization), but very expensive for short trips. Please confirm.
- **Recommendation:** full train route, floor applies to all ticket types, order as written above, round up to whole taka.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-43 · Ambiguous · R25.2, R25.3** Extra-coach surcharge: "20% for Shovon class" (SHOVAN only, or SHOVAN + S_CHAIR?) and "30% for Snigdha and upper class" (which classes are "upper": AC_S, AC_B, F_*?). Is the surcharge refundable with the base fare?
- **Recommendation:** 20% for SHOVAN and S_CHAIR, 30% for all other classes; surcharge is part of the base fare for refunds.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## F. Payment, notifications and real-time

**Q-26 · Missing rule · R19, R1.11** Ticket verification:
- Identifier: random ticket number / PNR, or a QR code with a signed token?
- Can guests verify, or only logged-in roles ("all role")?
- What is shown? (Recommended: masked NID and phone, name, train, date, seat, status.)
- **Recommendation:** random 10-character ticket code + QR containing it; logged-in roles only; masked personal data.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-27 · Missing rule · R11.2, R11.3** When is the feedback email sent (for example 1 hour after arrival at the passenger's destination)? Who reads the feedback (ADMIN? ORGANIZER?)
- **Recommendation:** 1 hour after scheduled arrival; ADMIN sees all feedback.
- 🟦 **SAKIB'S DECISION (custom, 2026-12-11).** (1) Feedback email exactly 1 hour after the passenger's scheduled arrival at their destination. (2) ADMIN can view all feedback. (3) The website displays a train journey experience rating based on passenger feedback. (4) It reflects submitted ratings and updates when new feedback arrives. (5) It shows the overall rating and the number of ratings. Aggregation logic is documented in BUSINESS_RULES.md (BR-27); Follow-up 2026-12-11: 1–5 stars, per train, shown before purchase (U4); ratings are final, complaint-only feedback is not counted, average shown from the first rating.

**Q-28 · External service · R11, R1.3** Email provider (CLAUDE.md requires approval):
- A) Nodemailer + Ethereal (fake inbox, perfect for learning and tests). B) Resend. C) Brevo. D) Nodemailer + Gmail app password.
- **Recommendation:** Nodemailer + Ethereal in development and tests, and Brevo or Resend free tier for the deployed demo.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-29 · New technology · R13** Real-time seat map technology (needs approval):
- A) Polling every few seconds. No new tool, simplest, more requests.
- B) Server-Sent Events. Built into browsers, one-way, no new library.
- C) Socket.IO (WebSocket). Two-way, popular, a new dependency.
- **Recommendation: C (Socket.IO)**, because R8 upgrade offers and TTE views also need push. Option B is the lighter alternative.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-37 · New technology · R3.4, R10.5, R11.2** Background jobs (expiry cleanup, payment polling, trip generation, feedback emails) need a scheduler.
- A) `setInterval` inside the server. B) node-cron (needs approval). C) BullMQ (Redis queue; more to learn).
- **Recommendation: B (node-cron)**, with the check at booking time as the safety net (CLAUDE.md database rules).
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## G. Caching, rate limiting, testing tools

**Q-30 · Missing rule · R14** What to cache: stations (long TTL), train info (long TTL), search results (short TTL, for example 30 s)? Seat maps should NOT be cached (they change too fast).
- **Recommendation:** as listed.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-31 · External service / new technology · R14, R30** Redis:
- Where does it run? A) Docker on your PC for development, B) Upstash free tier for the deployed demo. Both?
- Redis lock: a simple `SET NX PX` lock written by us, or the `redlock` library (needs approval)?
- If Redis is down: block bookings (safe) or continue with DB locks only?
- **Recommendation:** Docker locally + Upstash for the demo; our own simple `SET NX PX` lock (good for learning); if Redis is down, bookings still work because the DB constraint and row locks are the real protection.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-32 · Missing rule · R15** Rate-limit algorithm and limits.
- **Recommendation:** sliding window; login 5/min per IP, OTP 3/10 min per user, hold 10/min per user, search 60/min per IP.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-33 · New technology · R16.5** Load-test tool (not in the stack): k6, Artillery or autocannon.
- **Recommendation:** k6 (separate tool, not an npm dependency, clear reports).
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-34 · Ambiguous · R17** "Use grapify for graph representation of work." What is "grapify"?
- A) A specific tool you have in mind (please share the link).
- B) Graphs of the codebase or architecture (Mermaid diagrams in ARCHITECTURE.md).
- C) A graph of the work progress (GitHub insights, commit graph, a project board chart).
- **Recommendation:** please tell me what you meant; I will not guess.
- 🟦 **SAKIB'S DECISION (custom, 2026-12-11): use Graphify** for graph representation of the project/work. Do not substitute Mermaid or another tool. Nothing in the project folder mentions Graphify; a web search finds several projects with that name (most visible: `safishamsi/graphify`, a Python tool published on PyPI as `graphifyy` that builds a knowledge graph of a code folder). Follow-up 2026-12-11: Sakib confirmed `safishamsi/graphify` (U5). Installing it still needs approval in its task.

## H. Search helpers and profile

**Q-35 · Missing rule · R18.3** Recent searches: how many, and stored where? A) browser `localStorage` (works for guests, per device) B) database per user (works on every device).
- **Recommendation:** last 5, `localStorage` for guests + DB for logged-in users. (Or `localStorage` only, if you prefer simple.)
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-36 · Missing rule · R21.1** Which profile fields can be changed? Email/phone/NID are unique identities. Changing phone also changes the login name.
- **Recommendation:** name editable; email and phone editable only with a new OTP; NID not editable.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## I. Refunds

**Q-38 · Ambiguous · R22.1 to R22.6** Slab boundaries: exactly 48 h, 24 h, 12 h, 6 h before departure belong to which slab? Also: the "more than 48 hours" slab uses class-based minimums (40/30/25), but the others say "BDT 40 minimum" for every class. Is that on purpose? What if the minimum is bigger than the fare?
- **Recommendation:** the boundary belongs to the cheaper-for-passenger slab (for example exactly 48 h = "more than 48 h" slab); keep the document's minimums as written; deduction never exceeds the base fare.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-39 · Missing rule · R22.8** Counter tickets cannot be refunded online. Do we build a counter refund flow for COUNTER_STAFF?
- **Recommendation:** yes, a simple one in P8, using the same refund policy.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-40 · Missing rule · R22.10, R25** How is a trip marked as "Eid / special holiday" (no refunds)? Is it the same flag that allows extra coaches (R25)?
- **Recommendation:** one `specialOccasion` flag on the trip, set by the organizer; it enables extra coaches and blocks refunds.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-41 · Simulation · R22.12** Cancellation OTP by SMS and refund settlement to bKash / Nagad / Rocket / Upay / card within 8 working days.
- A) Real SSLCommerz sandbox refund API + simulated SMS. B) Fully simulated refund (status changes on a timer or admin button).
- **Recommendation: B**, with an Adapter so a real refund API can be plugged in later. Sandbox refund APIs are often limited.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

## J. Seat layouts, coaches, repository

**Q-42 · Missing rule · R24.3** Exact coach counts per class per train (for example AC_B 1, F_BERTH 1, AC_S 2, SNIGDHA 3, F_SEAT 2, F_CHAIR 2, S_CHAIR 4, SHOVAN 6)? Same for every train?
- **Recommendation:** one fixed default composition for all trains, in config; you give the numbers.
- 🟦 **SAKIB'S DECISION (custom, 2026-12-11).** One fixed default composition for every train: `AC_B 1, F_BERTH 1, AC_S 2, SNIGDHA 3, F_SEAT 2, F_CHAIR 2, S_CHAIR 4, SHOVAN 6`. AC_B and F_BERTH still only on night trains (Q-16), so day trains get no berth coaches.

**Q-44 · Ambiguous · R26** "Green = in progress": seats held by other users, or my own seats while I am paying?
- **Recommendation:** seats held by anyone else (HELD / PENDING_PAYMENT), as in the screenshots' legend.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-45 · Contradiction · R27.6, R27.8** Row counts: the S_CHAIR image appears to have 17 rows (document: 16) and the SNIGDHA image appears to have 15 rows (document: 16). Totals match (60 and 55). Also, exact seat numbering per position is hard to read in the small images.
- A) Follow the images (row layout as drawn). B) Follow the document's row counts.
- **Recommendation: A**, and if possible add larger screenshots. Totals are the same either way.
- 🟦 **SAKIB'S DECISION (custom, 2026-12-11): option B.** Follow the document's row counts: S_CHAIR 16 rows, SNIGDHA 16 rows. Totals stay S_CHAIR 60 and SNIGDHA 55. Follow-up 2026-12-11 (U6): the empty places are the door/washroom areas at both ends of the coach; grids in BUSINESS_RULES.md BR-45.

**Q-46 · Missing rule · R27** Coach codes: the screenshots use Bangla letters (KA, KHA, GA, CHA, THA, SCHA, ...). Do we use the same naming, and how is the seat label built (for example `KA-12`)?
- **Recommendation:** same style: coach code + seat number (`KA-12`), berths with `LO`/`UP`.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-47 · External service · R28.6** Hosting for CD (needs approval): for example frontend on Vercel or Netlify, backend on Render or Railway, database on Supabase, Redis on Upstash.
- **Recommendation:** Vercel (frontend) + Render (backend), all free tiers.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-48 · Contradiction · R29.2, R28.6 vs CLAUDE.md section 7** The document says each feature branch merges into `main` through a pull request, and CD deploys on merge to `main`. Your rules say features merge into `dev`, and only you promote `dev` → `main`.
- A) Keep your `dev` strategy; use pull requests for feature → `dev` and for `dev` → `main`. CD runs on `main`. This still satisfies "main stable, no direct pushes".
- B) Drop `dev` and merge features straight into `main`.
- **Recommendation: A.** Please confirm the reviewer of this project accepts it.
- ✅ **APPROVED (2026-12-11):** Sakib approved the recommendation above exactly as written. Recorded in BUSINESS_RULES.md.

**Q-49 · Missing rule · R29.1** The repository must be public. Is the current GitHub remote public? Demo credentials in the README must be fictional and must not be real admin passwords.
- ✅ **Approved part:** demo credentials in the README must be fictional. ⚠️ **Not answered by a recommendation:** whether `github.com/mdnazmusakib/eTrainTicket` is public could not be checked from here. Follow-up 2026-12-11: Sakib confirmed the repo is public (U8).

**Q-50 · Housekeeping** The F_BERTH image is named `F_BREATH.png`. Rename it to `F_BERTH.png`? (Not changed by this audit.)

---
- ✅ **Answered 2026-12-11:** Sakib renamed the file to `F_BERTH.png` himself (verified in the folder).

## K. Security risks

| # | Risk | Where | Mitigation to plan |
|---|---|---|---|
| S1 | Duplicate accounts / identity reuse | R1.1 | DB unique constraints on email, phone, NID; normalise phone format before saving. |
| S2 | Password and token theft | R1.4 | bcrypt hashing, short JWT expiry, secrets in `.env` only, never return hashes. |
| S3 | Brute force on login and OTP | R1.3, R1.4, R22.12 | Rate limiting (R15), OTP expiry and attempt counter. |
| S4 | Privilege escalation (a user acting as ORGANIZER / ADMIN) | R1.6, R1.7 | Role checks on the server for every route, not only hidden buttons in React. |
| S5 | Personal data leak (NID, phone) | R1.11, R19 | Mask NID/phone in verification and TTE views; only fictional data in tests and demo. |
| S6 | Payment fraud: fake or replayed webhook, amount tampering | R10.4 | Always re-validate with the gateway's validation API, compare amount and booking id, unique transaction id. |
| S7 | Duplicate charges | R10.3 | Idempotency keys. |
| S8 | Double booking | R3, R8 | DB unique constraint on trip + seat + segment + row locks in a transaction. |
| S9 | Ticket forgery | R19 | Random, non-guessable ticket codes or signed QR. |
| S10 | Injection (SQL, script) | all inputs | Zod validation, Prisma parameterised queries, `$queryRaw` only with tagged templates. |
| S11 | Secrets in Git | R29 | `.gitignore` for `.env`, `.env.example` only, review staged files before each commit. |
| S12 | Abuse of hold to block seats (holding many seats repeatedly) | R3, R4 | 4-ticket limit includes holds, hold expiry, rate limit on hold endpoint. |
| S13 | CSRF / XSS if tokens are in cookies or local storage | R1.4 | httpOnly cookies + SameSite, or careful token storage; React escaping; no `dangerouslySetInnerHTML`. |

## L. Performance risks

| # | Risk | Where | Mitigation to plan |
|---|---|---|---|
| P1 | Search across 122 trains × stops × segments × classes is heavy | R2.6, R2.7 | Indexes on stop station + trip date, pre-computed segment availability counts, short cache (R14). |
| P2 | Lock contention when many users target the same seats (Eid rush) | R3, R7, R12 | Short transactions, lock only the needed rows, Redis lock before DB transaction. |
| P3 | Segment rows multiply quickly (seats × segments × trips) | R8 | Store only reserved segments (not free ones); index (trip, seat, segment). |
| P4 | Real-time updates to many viewers | R13 | Rooms per trip + coach, send only changed seats. |
| P5 | Background jobs scanning large tables | R3.4, R10.5, R11.2 | Index on `status` + `expires_at`; process in batches. |
| P6 | Cache serving stale availability | R14 | Short TTL + invalidation on booking change; final check always in the DB. |
| P7 | Free-tier hosting limits (Supabase, Render sleep, Upstash request caps) | R28.6 | Keep load tests on local / test environment, not on free production. |

## M. External service dependencies

> Update 2026-12-11: the approvals in the last column were granted with the business rules (see `docs/BUSINESS_RULES.md`, BR-28, BR-31, BR-33, BR-41, BR-47 and "Technology approvals recorded"). Follow-up: Brevo chosen for the demo (U7); Graphify source confirmed (U5). A webhook tunnel (for example ngrok) was not decided and still needs approval if wanted.

| Service | Needed for | Real or simulated (proposal) | Approval needed |
|---|---|---|---|
| Supabase PostgreSQL | All data | Real (separate test DB) | Already in stack |
| Redis (Docker locally / Upstash) | Locks, cache, rate limits | Real | Hosting choice: Q-31 |
| SSLCommerz sandbox | Payments | Real sandbox, never live | Already required by R10 |
| Email provider | R1.3, R11 | Real (Ethereal in dev/tests) | Yes: Q-28 |
| SMS gateway / Firebase Auth | R1.3, R8.6, R22.12 | Simulated (proposal) | Yes: Q-01, Q-41 |
| Hosting for frontend and backend | R28.6 | Real (free tiers) | Yes: Q-47 |
| GitHub + GitHub Actions | R28, R29 | Real | Already in stack |
| Tunnel for webhooks in local dev (for example ngrok) | R10.4 testing on your PC | Optional; polling covers local dev | Yes, if used |
| Load-test tool (k6) | R16.5 | Real tool, local runs | Yes: Q-33 |

## N. Requirements that need simulation instead of real-world integration

| Requirement | What is simulated | Why |
|---|---|---|
| R8.5, R8.6 | Train running and arrival at stations (button for TTE / organizer, CLAUDE.md section 10) | No real GPS or train data feed. |
| R8.6, R22.12, possibly R1.3 | SMS messages (shown in a dev log / in-app notification) | SMS gateways cost money and need real numbers. |
| R10 | Payments through SSLCommerz **sandbox** only | No real money in a learning project. |
| R22.12 | Refund settlement to bKash / Nagad / card within 8 working days | No real payouts; status changes simulated. |
| R22.11 | Railway-initiated train cancellation | Triggered by an admin/organizer action. |
| R22.10, R25 | Eid / special-holiday periods | Flag set by the organizer, not a real calendar feed. |
| R1.1 | NID ownership | We validate format and uniqueness only; no national ID database check. Fictional NIDs only. |
| R7, R11.2 | Time passing (10-day window, 48 h unlock, journey finished) | Tests use a fake clock; a dev-only "time travel" setting may help manual testing (needs approval). |
