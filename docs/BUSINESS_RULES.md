# Business Rules (approved decisions)

> **This file is the source of truth for business rules.** If another document disagrees, this file wins, and the other document must be fixed.
> **Approved by:** Sakib, 2026-12-11 (requirements audit approval).
> **History of options and trade-offs:** `docs/OPEN_QUESTIONS.md`. Each rule `BR-xx` answers question `Q-xx` there.
> **Coding has NOT started.** Approval of these rules does not authorize implementation; each task still needs its own plan and approval (CLAUDE.md section 4).
> Rules marked 🟦 are Sakib's own custom decisions. All others are Claude's recommendations, approved by Sakib exactly as written.
> All times use Asia/Dhaka time. All money is stored and calculated as integers (see BR-23).

---

## 1. Sakib's six custom decisions 🟦

### BR-08 🟦 Ticket limit per user (R4)
- **Decision:** Q-08 option C.
- **Rule:** A user may have at most **4 tickets per day, across all trains**.
- **Counted statuses:** `HELD`, `PENDING_PAYMENT`, `CONFIRMED`. `EXPIRED` and `CANCELLED` do not count.
- **Standing tickets count** toward the 4.
- The check runs inside the same database transaction as the hold, so two parallel requests can never push the total above 4.
- **Reason:** Sakib's choice; it spreads tickets fairly across users on busy days.
- **"Day" = purchase date** (U1, 2026-12-11): the Asia/Dhaka calendar day on which the seats are held or bought, not the journey date. Example: on 1 May a user buys 4 tickets for 5 May. They cannot buy more on 1 May (for any train or date), but can buy again on 2 May.
- **Midnight rule: the day of the first hold counts** (U11, answered by Sakib 2026-12-11, from ARCHITECTURE.md O-1). If a user holds seats at 23:58 on 1 May and pays at 00:03 on 2 May, the tickets count for **1 May**. The day is fixed when the booking is first held and never changes later.
- **Shared by NID across channels** (U10, 2026-12-11): counter tickets and online tickets share the same limit, tracked by NID. One person can buy at most 4 tickets per day in total, from the counter or online.

### BR-23 🟦 Fare rate per kilometre and standing price (R9, R12)
- **Rates (BDT per km), exactly:**

```js
const RATE_PER_KM = {
  AC_B: 5.75,
  AC_S: 3.85,
  SNIGDHA: 3.20,
  F_BERTH: 3.35,
  F_SEAT: 2.25,
  F_CHAIR: 2.05,
  S_CHAIR: 1.65,
  SHOVAN: 1.35,
};
```

- Do not change these rates and do not invent other rates.
- To keep money as integers, the code may store the same values in paisa per km (575, 385, 320, 335, 225, 205, 165, 135). This is the same value, not a new rate.
- **Standing ticket price = exactly 50% of the SHOVAN seat fare** for the same journey. This applies in fare calculation, online booking, counter sales and all related tests.
- **Reason:** Sakib's chosen price list.
- **Standing price formula** (U2, 2026-12-11: the 50% is taken before the service charge):
  `standing fare = round up to whole taka(50% × SHOVAN seat fare before service charge) + BDT 20 service charge`.
  "SHOVAN seat fare before service charge" = billable km × 1.35, plus the extra-coach surcharge if the standing ticket is in an extra coach (BR-24 order).
  Example: train 701 CGP → DAC: SHOVAN seat base = 260 × 1.35 = 351 → 50% = 175.5 → 176 → + 20 = **196 BDT** (the seat costs 371 BDT).
  **Changed by Sakib on 2026-12-15: see "Standing tickets" in section 4.**
- **Upgrade from standing to seat is free** (U3, option A, 2026-12-11): a standing passenger who accepts a vacant seat during the journey pays nothing extra (BR-22). **Changed by Sakib on 2026-12-15: see "Standing tickets" in section 4.**

### BR-27 🟦 Post-journey feedback and train rating (R11)
- **Email timing:** the feedback email is sent **exactly 1 hour after the passenger's scheduled arrival time at their own destination station** (not the train's final stop).
- **Who sees feedback:** ADMIN can view all passenger feedback (ratings, reviews, complaints).
- **Public rating:** the website shows a train journey experience rating based on passenger feedback. It shows **the overall rating and the number of submitted ratings** (for example "4.3 out of 5 · 128 ratings"), and it updates when new feedback is received.
- **Aggregation logic (confirmed by Sakib, U4, 2026-12-11):**
  1. One rating per paid **booking** (not per seat), submitted only after the journey (through the email link or purchase history). More details: "Feedback and train rating" in section 4.
  2. Rating scale: whole stars 1 to 5 (**confirmed by Sakib**, U4).
  3. Ratings are grouped by **train** (train number). Each train has its own rating (**confirmed by Sakib**, U4).
  3b. The rating is shown **before purchase**: on search results and on the train information page (**confirmed by Sakib**, U4).
  4. Overall rating = arithmetic mean of all submitted ratings for that train: `sum of stars ÷ number of ratings`.
  5. Displayed rounded to 1 decimal place, together with the count. With 0 ratings the site shows "No ratings yet".
  5b. A rating is **final** once submitted (it cannot be edited).
  5c. Feedback with only a complaint or review and **no stars does not count** in the average or the count.
  5d. The average is shown **from the first rating** (no minimum number).
  6. The database keeps the individual ratings (source of truth). The average is recalculated (or a stored sum + count is updated in the same transaction) whenever a rating is saved, so the displayed value is always current. If the value is cached (BR-30), the cache entry is cleared on every new rating.
  - Example: ratings 5, 4, 4, 3 → (5+4+4+3) ÷ 4 = 4.0 → shown as "4.0 out of 5 · 4 ratings".
- **Reason:** Sakib's choice; the count makes the average understandable.

### BR-34 🟦 Graphify for graph representation (R17)
- **Decision:** use **Graphify**. Do not substitute Mermaid or any other tool for this requirement.
- **What was found (2026-12-11):** nothing in the project folder mentions Graphify. A web search shows several projects called "graphify". The most visible one is `github.com/safishamsi/graphify`, a Python tool (PyPI package `graphifyy`) that turns a code folder into a knowledge graph. Other repositories with the same name also exist.
- **Confirmed source (U5, 2026-12-11):** `github.com/safishamsi/graphify` (PyPI package `graphifyy`).
- **The project moved (seen on 2026-12-17):** this address now leads to `github.com/Graphify-Labs/graphify`. The PyPI package is the same. Sakib approved version 0.9.130 in `D:\tools\graphify`, only for code and without AI.
- **Rule:** Graphify is Python, outside the JavaScript-only app stack, so it is a developer tool only (never an app dependency). Installing it happens only inside its approved task (P9), with an explanation first (CLAUDE.md section 2).

### BR-42 🟦 Coach composition per train (R24)

```js
const DEFAULT_COACH_COUNTS = {
  AC_B: 1,
  F_BERTH: 1,
  AC_S: 2,
  SNIGDHA: 3,
  F_SEAT: 2,
  F_CHAIR: 2,
  S_CHAIR: 4,
  SHOVAN: 6,
};
```

- The same default for every train.
- AC_B and F_BERTH coaches are added **only to night trains** (BR-16). Day trains get the other 6 classes only.
- Resulting capacity (from the seat totals in BR-45 / R27):

| Class | Coaches | Seats per coach | Seats |
|---|---|---|---|
| AC_B (night only) | 1 | 18 | 18 |
| F_BERTH (night only) | 1 | 22 | 22 |
| AC_S | 2 | 33 | 66 |
| SNIGDHA | 3 | 55 | 165 |
| F_SEAT | 2 | 33 | 66 |
| F_CHAIR | 2 | 54 | 108 |
| S_CHAIR | 4 | 60 | 240 |
| SHOVAN | 6 | 56 | 336 |
| **Day train total** | **19 coaches** | | **981 seats** |
| **Night train total** | **21 coaches** | | **1,021 seats** |

- Standing capacity: 6 SHOVAN coaches × 5 standing tickets (BR-21) = up to 30 standing tickets per segment.
- Extra coaches (R25, BR-40, BR-43) are added on top of this default.

### BR-45 🟦 Seat-layout row counts (R27)
- **Decision:** Q-45 option B. Follow the feature document's row counts, not the apparent rows in the images.
- S_CHAIR: **16 rows**, **60 seats**. SNIGDHA: **16 rows**, **55 seats**. Totals must not change.
- All other layouts follow the document (and the images agree): AC_B 9 × 2 = 18, F_BERTH 11 × 2 = 22, AC_S 11 × 3 = 33, F_SEAT 11 × 3 = 33, F_CHAIR 14 rows = 54, SHOVAN 17 rows = 56.
- **Grid layouts (U6, answered 2026-12-11).** Sakib explained that the empty places at both ends of a coach are where the **doors** are (each coach has doors at both ends) and each end also has a **washroom**. So all empty places are at the two ends of the coach, never in the middle. Legend: `■` seat, `·` door/washroom area (no seat). Columns: left window, left aisle | right aisle, right window. Seats are numbered front to back, and inside a row in the direction of that class's screenshot (corrected 2026-12-14, see section 4): **left to right** in SHOVAN, F_CHAIR, AC_B and F_BERTH (for example SHOVAN `KA-1` is front-left); **right to left** in AC_S, F_SEAT, S_CHAIR and SNIGDHA.

```
S_CHAIR (16 rows, 60 seats, 4 empty)
Row 1      · ■ | ■ ■   3   <- door/washroom end
Row 2      · ■ | ■ ■   3
Rows 3-8   ■ ■ | ■ ■   24
- - - section divider (no places removed) - - -
Rows 9-14  ■ ■ | ■ ■   24
Row 15     ■ ■ | ■ ·   3
Row 16     ■ ■ | ■ ·   3   <- door/washroom end
                       = 60

SNIGDHA (16 rows, 55 seats, 9 empty)
Row 1      ■ · | · ·   1   <- door/washroom end ("1 single seat top-left")
Rows 2-8   ■ ■ | ■ ■   28
- - - section divider (no places removed) - - -
Rows 9-14  ■ ■ | ■ ■   24
Row 15     · · | · ■   1   ("2 single seats bottom-right")
Row 16     · · | · ■   1   <- door/washroom end
                       = 55
```
- The layout config stores the empty places as non-seat cells (door/washroom), so the seat map draws them as blank space and they can never be booked.

---

## 2. Approved recommendations

| Rule | Topic (R-numbers) | Approved rule | Reason |
|---|---|---|---|
| BR-01 | Verification channel (R1.3) | Email OTP/link is real; SMS is simulated (OTP logged or shown in a dev inbox) behind an adapter. | Real email integration to learn; SMS costs money. |
| BR-02 | Unverified users (R1.3) | Can log in and search, cannot book. | Lets people explore, protects bookings. |
| BR-03 | Input formats (R1.1) | Phone `^01[3-9]\d{8}$`; NID exactly 10, 13 or 17 digits; password at least 8 characters. Fictional data only. | Bangladesh formats; simple and testable. |
| BR-04 | Sessions (R1.4, R21.2) | Short access JWT (15 min) + refresh token in an httpOnly cookie; refresh tokens revoked on password change. Built beginner-first. | Industry standard and safer. |
| BR-05 | Roles (R1.6) | One role per user; every role can also do normal USER actions. | Simpler checks and tests. |
| BR-06 | Counter sales (R1.9) | Payment recorded as cash, no gateway; no account required. The 4-per-day limit (BR-08) is tracked by NID and **shared between counter and online tickets** (U10). Standing tickets at the counter use the BR-23 price. **No service charge at the counter (Sakib, 2026-12-16), see section 4.** | Matches a real counter; one person cannot exceed 4 by mixing channels. |
| BR-07 | TTE upgrades (R1.12) | Only standing → seat upgrades. Class upgrades are out of scope for now. | Keeps scope small. |
| BR-09 | Hold time (R3.2, R10.2) | **8 minutes** from the click on "Continue". Starting the payment adds **2 minutes** to the time that is left, **once** (6:00 left becomes 8:00). So seats are kept for at most 10 minutes. Both in config. **Changed on 2026-12-15 (before: 15 minutes in total), and corrected by Sakib on the same day: 2 minutes are added, the time does not start again. See section 4.** The clock of the server decides; the exact end is too late. The payment page closes 1 minute before the end. | Seats are free again sooner, and everyone has enough time to pay. |
| BR-10 | Trains vs organizer trips (R2.3) | Seeded templates create daily trips automatically; organizers can also create one-off special trains. | Uses the provided data and still meets R2. |
| BR-11 | Refund state (R5) | Booking becomes `CANCELLED`; refund progress is tracked in a separate `Refund` table. | Small booking state machine. |
| BR-12 | Search time (R2.8) | Search by date only; results sorted by departure time. | Simple and enough. |
| BR-13 | Trip generation (R2.2, R7.1) | Always keep **12 days** of trips: today, the next 10 days, and one more day that nobody sees before its sale opens. A daily job adds the new day. **Changed on 2026-12-15 (before: 11 days), see section 4.** | The sale opens at 00:00, so the trips must exist before that moment. |
| BR-14 | Passenger details (R22.9) | No per-seat passenger details; the ticket carries the account holder's name and NID. | Linked to BR-25. |
| BR-15 | Payment edge cases (R5.5, R10.7) | A late success confirms the booking if the seats are still free; if not, the booking is marked for an automatic full refund. A gateway fail or cancel returns the booking to HELD while the hold time remains. | Never charge without a seat. |
| BR-16 | Night train (R6.2, R24.2) | Night train = has a time on the next day (`+1`) OR departs its origin between 20:00 and 05:00. Stored as a computed flag that the organizer can override. | Covers both real cases; flexible. |
| BR-17 | Window moments (R7.1, R7.6) | Both counted from the train's departure time at its origin: sales open = departure − 10 days; open pool = departure − 48 hours. **Sales opening changed on 2026-12-15: 00:00 of the day, see section 3.** | One clock for all stations. |
| BR-18 | Quota formula (R7.3) | Per class. Each eligible boarding station's share is proportional to its distance to the terminal. Floor rounding; the remainder goes to the origin station. Quotas are seat counts, not fixed seats. | Fair, simple, matches the document. |
| BR-19 | Quota cutoff (R7.4) | 65% of route distance, stored in config. | Middle of the document's 60–70%. |
| BR-20 | Quota vs seat reuse (R7.5, R8.2) | Segment reuse only happens after the 48-hour open pool. | Consistent with R7. |
| BR-21 | Standing scope (R8.4, R12) | Standing tickets are sold when SHOVAN seats are sold out for the passenger's segment; limit 5 per SHOVAN coach per segment. **Changed by Sakib on 2026-12-15: see "Standing tickets" in section 4.** | Consistent with R12. |
| BR-22 | Upgrade offers (R8.6) | Offer sent to all standing passengers at once; the first to accept wins (DB lock); offer valid 5 minutes; in-app notification + simulated SMS. **No extra charge** for the upgrade, re-confirmed by Sakib after the standing price became 50% (U3: option A). **Changed by Sakib on 2026-12-15 (50 taka) and on 2026-12-16 (no 5-minute offer): see "TTE and the change to a seat" and its correction in section 4.** | Simple; no payment needed on a moving train. |
| BR-24 | Fare details (R9.2, R9.3) | "Total route distance" = the train's full route (origin → terminal). The 60% floor applies to all ticket types. Order: (billable km × rate) → + extra-coach surcharge → (for standing: × 50%) → round up to whole taka → + BDT 20 service charge. | Matches the document's formula and U2. |
| BR-25 | Booking shape (R3, R4) | One booking = one trip + one class; seats may be in different coaches of that class; the buyer's details are used for all seats. Changing the class clears the chosen seats (confirmed 2026-12-15). | Matches the screenshots' flow. |
| BR-26 | Ticket verification (R19, R1.11) | Random 10-character ticket code (PNR) + QR with a link that contains it (2026-12-15); only logged-in roles can verify; NID and phone masked. | Hard to guess, protects privacy. |
| BR-28 | Email provider (R11, R1.3) | **Changed by Sakib (2026-12-16): the app never sends a real email or SMS, also online. See "Emails and SMS stay in the app" in section 4.** Before: Nodemailer + Ethereal in development (automated tests use a fake sender, see section 4, 2026-12-14); **Brevo** free plan for the deployed demo (U7). | Brevo's free plan allows about 300 emails/day against Resend's 100/day, and Resend's free test sender only delivers to your own address until you verify a domain you own (this project has no domain). |
| BR-29 | Real-time seat map (R13) | Socket.IO. Target: other users see a change within 2 seconds (2026-12-15). | R8 upgrade offers and TTE views also need push. |
| BR-30 | Caching (R14) | Cache stations (long TTL), train info (long TTL), search results (short TTL, about 30 s). Never cache seat maps. | Read-heavy data only. |
| BR-31 | Redis (R14, R30) | **Upstash for development and the demo; a Redis container in CI.** No Docker on the PC (Sakib, 2026-12-14; before: Docker locally). Our own simple `SET NX PX` lock; if Redis is down, bookings still work because the DB constraint and row locks are the real protection. | The PC has little memory; DB stays the guard. |
| BR-32 | Rate limits (R15) | Sliding window. All requests of one logged-in user together: 300/min, counted in the memory of the server (idea of Claude, approved by Sakib, 2026-12-17). Login 20/min per IP (5 until 2026-12-16) and 10 wrong logins per 15 min per phone number, OTP 3 per 10 min per user, hold 10/min per user, search 60/min per IP. Payment start 10/min per user, and messages about one payment 10/min for this payment (2026-12-15). | Protects the riskiest endpoints. |
| BR-33 | Load testing (R16.5) | k6 (separate tool, not an npm dependency). | Clear reports. |
| BR-35 | Recent searches (R18.3) | The last 5 searches of the user, in the database. **Changed on 2026-12-15: guests have no list any more, because the search needs a login (section 4).** | Works on every device. |
| BR-36 | Profile edits (R21.1) | Name editable; email and phone editable only with a new OTP; NID not editable. | Protects identity fields. |
| BR-37 | Scheduler (R3.4, R10.5, R11.2) | node-cron, with the check at booking time as the safety net. A timer for each hold tells open pages at once (2026-12-15). | Simple and readable. |
| BR-38 | Refund slab boundaries (R22.1–R22.6) | An exact boundary belongs to the slab that is cheaper for the passenger (for example exactly 48 h = "more than 48 h" slab). Keep the document's minimums as written. The deduction never exceeds the base fare. | Passenger-friendly, predictable. |
| BR-39 | Counter refunds (R22.8) | A simple counter refund flow for COUNTER_STAFF in P8, using the same refund policy. | Counter tickets need a refund path. |
| BR-40 | Holiday trains and XTRA coaches (R22.10, R25) | **Changed by Sakib on 2026-12-16** (before: one mark on an existing trip). A **holiday train** is a new, separate train for a period. An **XTRA coach** is one more coach on a train for a period. Tickets for both cannot be cancelled by the passenger. Normal seats on normal trains can. See "Holiday trains and XTRA coaches" in section 4. | Nobody in a normal seat loses anything. |
| BR-41 | Refund settlement (R22.12) | Fully simulated refund (status changes on a timer or admin button), behind an adapter so a real API can be plugged in later. | Sandbox refund APIs are limited. |
| BR-43 | Surcharge (R25) | +20% for SHOVAN and S_CHAIR; +30% for all other classes. For XTRA coaches, and also for all seats of a **holiday train** (Sakib, 2026-12-16). The surcharge is part of the base fare for refunds. | Clear class mapping. |
| BR-44 | Green seats (R26) | Green = seats held by anyone else (HELD / PENDING_PAYMENT), as in the screenshots' legend. | Matches the screenshots. |
| BR-46 | Coach and seat labels (R27) | Coach code in the screenshots' style + seat number (for example `KA-12`); berths use `LO` / `UP`. | Familiar to users. |
| BR-47 | Hosting (R28.6) | Vercel (frontend) + Render (backend) + Supabase (DB) + Upstash (Redis), free tiers. | Free and well documented. |
| BR-48 | Branching vs R29 (R28.6, R29.2) | Keep the `dev` strategy (CLAUDE.md section 7). Pull requests for feature → `dev` and for `dev` → `main`. CD runs on `main`. | Keeps `main` stable and satisfies R29. |
| BR-49 | Public repo and demo credentials (R29.1, R29.4) | The repo `github.com/mdnazmusakib/eTrainTicket` is public (U8). Because it is public, demo credentials in the README are fictional, never real admin passwords, and no secrets are ever committed. | R29 requires a public repo; public means anyone can read it. |
| BR-50 | A payment company is down (R10.1) | **After 2 tries in a row without an answer, it cannot be chosen for 2 minutes** (Sakib, 2026-12-15; "never all companies at once" also confirmed by Sakib on 2026-12-15). One more try without an answer starts the next pause. An open payment page still works. Never all companies at once: then the user could not even try, and the hold would count as unpaid (BR-32). A company that answers "no" is not down. | Nobody waits 10 seconds for nothing. |

**Technology approvals recorded:** Nodemailer + Ethereal (and Brevo for the demo), Socket.IO, node-cron, a Redis client (own lock, no `redlock`), Docker, Upstash, k6, Vercel, Render. Each one is still added only inside an approved task, with an explanation first (CLAUDE.md section 2). Graphify: source confirmed (`safishamsi/graphify`), install approved only inside its P9 task. QR code: `qrcode.react` 4.2.0 for the website (approved by Sakib, 2026-12-15). Payment companies: plain HTTP without a package (approved 2026-12-15).

---

## 3. Worked fare examples (using BR-23 and BR-24)

Train 701 Subarna Express, Chattogram (CGP, 0 km) → Dhaka (DAC, 260 km). Total route = 260 km, so the 60% floor = 156 km.

| Journey | Class | Actual km | Billable km | Base fare | + service charge | Total |
|---|---|---|---|---|---|---|
| CGP → DAC | SHOVAN | 260 | 260 | 260 × 1.35 = 351.00 → 351 | + 20 | **371** |
| CGP → DAC | SNIGDHA | 260 | 260 | 260 × 3.20 = 832.00 → 832 | + 20 | **852** |
| CGP → DAC | AC_S | 260 | 260 | 260 × 3.85 = 1,001.00 → 1,001 | + 20 | **1,021** |

| CGP → DAC | SHOVAN **standing** | 260 | 260 | 351 × 50% = 175.50 → 176 | + 20 | **196** |

Rounding up happens once, on the fare before the service charge (BR-24).

---

## 4. Follow-up answers (2026-12-11)

### Answered by Sakib on 2026-12-11

| ID | Question | Answer (now part of the rules above) |
|---|---|---|
| U1 | Which "day" for the 4-ticket limit? | The **purchase date** (BR-08). |
| U11 | Hold before midnight, payment after midnight: which day counts? | The **day of the first hold** (BR-08). Asked in ARCHITECTURE.md O-1. |
| U2 | Base for the 50% standing price | The 50% is taken **before the service charge** (BR-23). |
| U4 (main part) | Rating scale, grouping, placement | **1–5 stars, per train, visible to users before they buy** (BR-27). |
| U5 | Which Graphify? | `github.com/safishamsi/graphify` (BR-34). |
| U7 | Brevo or Resend? | Choose the better free option: **Brevo** (BR-28). **Not needed any more (Sakib, 2026-12-16).** |
| U8 | Is the repo public? | Yes, `github.com/mdnazmusakib/eTrainTicket` is public (BR-49). |
| U9 | Rename `F_BREATH.png`? | Sakib renamed it to `F_BERTH.png` himself (verified in the folder). |
| U10 | Counter + online limit | Shared by NID: one person can buy at most 4 tickets per day, from the counter or online (BR-06, BR-08). |
| U3 | Does an upgraded standing passenger pay more? | **No** (option A): the upgrade is free (BR-22, BR-23). |
| U4 (remaining) | Rating edits, complaint-only feedback, minimum count | Ratings are final; complaint-only feedback is not counted; average shown from the first rating (BR-27). |
| U6 | Empty places in the 16-row grids | Empty places are the door/washroom areas at both ends of the coach; grids in BR-45 (option A for both coaches). |

### Clarification of BR-16 (2026-12-14)

| Question | Options | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|---|
| Is a train that departs at exactly 05:00 a night train? | A) No, night ends when 05:00 starts. B) Yes, 05:00 is included. | **A: not a night train.** | It affects only trains 730 and 732, which depart at exactly 05:00 and have no next-day time. Claude recommended A and Sakib accepted it. |

The other edge was already clear: 20:00 itself counts as night, because the approved answer (Q-16) counted 27 trains departing between 20:00 and 05:00, and only that reading gives 27. Result: **32 night trains**, 90 day trains. No rule changed.

### Correction of BR-45: direction of the seat numbers (2026-12-14)

The old text said that all coaches are numbered right to left "as in the screenshots", with `KA-1` front-right. Enlarged, the screenshots show the opposite for SHOVAN, F_CHAIR, AC_B and F_BERTH.

| Question | Options | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|---|
| Which way do the numbers run inside a row? | A) Per class, as in its screenshot. B) Right to left in every coach. | **A: "Follow the screenshots class by class."** | It matches the screenshots. The cost is one setting per layout. |

Row counts, totals and empty places of BR-45 did not change. Because S_CHAIR and SNIGDHA have 16 rows here, some of their seats have a different place than in the images.

### Trips and coach codes: BR-13, BR-42, BR-46 and the off day (2026-12-14)

| Question | Options | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|---|
| Which coach codes, in which order? | A) Bangla letter order. B) Sakib's own list. | **A:** KA, KHA, GA, GHA, UMA, CHA, SCHA, JA, JHA, NEO, TA, THA, DA, DHA, PA, PHA, BA, BHA, MA, RA, LA | 21 different codes, enough for a night train. Letters whose English spelling repeats are left out. |
| Which class gets which code? | A) Grouped by class, the same on every train. B) As in the screenshots. | **A:** SHOVAN 6, S_CHAIR 4, F_SEAT 2, F_CHAIR 2, SNIGDHA 3, AC_S 2, then AC_B and F_BERTH on night trains | Coaches of one class stay together, and a class has the same codes on every train. |
| What does the off day mean for a train that crosses midnight? | A) It does not leave its origin on that date. B) It does not run at all on that date. | **A.** The service date is the Asia/Dhaka date of departure from the origin. | Fits BR-17. A train that left the evening before may still arrive on its off day. |
| Do the "next 11 days" of BR-13 include today? | A) Yes, today + 10. B) No, from tomorrow. | **A** | Sales open 10 days before departure, so today + 10 is the last day on sale. |
| How are extra coaches named (R25, built in P8)? | Sakib's own rule | Prefix `XTRA-`, for example `XTRA-KA` | Extra coaches are easy to recognise. |

Trips that already exist are never changed by a new run. A changed night setting (BR-16) only affects trips created later.

### Accounts and login: BR-03, BR-04, BR-05, BR-28, BR-32 (2026-12-14)

| Question | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|
| How long does a login last without using the app? | **7 days.** Every use starts the 7 days again. The other options were 1 and 30 days. | Comfortable, but a stolen cookie does not work for long. |
| When does a changed role count? | **At once.** Staff routes read the role from the database. The other option was to wait up to 15 minutes. | A removed staff member loses access immediately. |
| The built-in admin's email, phone and NID? | **Fictional values in `.env`.** The admin is already verified. | No exception to "every user has all three". |
| Does a 409 name the field that is already used? | **Yes** | Easy to correct the form. The cost: a stranger can find out that a number is registered. |
| Longest password? | **72 bytes.** Longer ones are refused with a message. | bcrypt ignores everything after that. |
| Email code or link (BR-01)? | **6-digit code, 10 minutes, 5 wrong tries** | Simple to type and to test. |
| Must the phone be verified at registration? | **No, only the email.** The simulated SMS code is used when the phone number changes (BR-36). | R1.3 asks for one of the two. |
| Limit for register (BR-32)? | **30 per hour per IP** (Sakib, 2026-12-16; before: 10) | Stops mass registration. |
| Emails in automated tests? | **A fake sender.** This changes BR-28: Ethereal is for trying by hand, not for automated tests. | CI then needs no internet. |
| Can the admin's role change, or can there be a second admin? | **No** to both | The admin cannot lock themselves out. |
| Forgot password? | **Not in P2** | No requirement asks for it. |

### Email codes, rate limits and Redis: BR-01, BR-02, BR-31, BR-32 (2026-12-14)

| Question | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|
| Where does Redis run? | **Upstash** for development and the demo, a **container in CI**. Other options: Docker or WSL on the PC. | Nothing to install on a PC with little memory. |
| Which Redis do the tests use? | **A small one in memory** on the PC, the real one in CI. `npm run test:redis` runs the same limiter tests on Upstash. | Tests need no internet, but the real script is still tested. |
| Does the code sent at registration count in the limit of 3 per 10 minutes? | **Yes** | One simple rule for all code emails. |
| What happens to accounts that are never verified? | **They stay.** The user can ask for a new code at any time. | No cleanup job needed. The cost: the phone, email and NID stay used. |
| When do the simulated SMS and the dev inbox come? | `SmsLog` and its endpoint in subtask 3, the page in subtask 4 | SMS is first needed when a phone number changes (BR-36). |
| Redis library? | **`redis`** (the official one) | Maintained by Redis itself. |

### Real emails: BR-28 (2026-12-14)

**Replaced on 2026-12-16** by "Emails and SMS stay in the app" at the end of this section.

Development stays with Ethereal. Real delivery through Gmail, with an account only for this project, is set up **before the deployment in P9** (Sakib, 2026-12-14). Render's free plan blocks the email ports 25, 465 and 587, so P9 also checks an email service with an HTTPS API.

### Roles, profile and simulated SMS: BR-01, BR-04, BR-05, BR-32, BR-36 (2026-12-14)

| Question | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|
| Who can read the simulated SMS? | **Each logged-in user, but only their own messages**, also in the online demo. | Otherwise nobody could change a phone number in the demo. |
| Is the current password needed to change the email or phone? | **Yes** | Someone with an open browser cannot take over the account. |
| Who stays logged in after a password change? | **Only this device.** All other logins end. | Comfortable, and a thief is out. |
| Can an unverified user get a staff role? | **No.** The email must be verified first. | Staff must be reachable. |
| May an unverified user change a mistyped email? | **Yes.** The right code for the new email also verifies the account. | Otherwise the account would be lost. |
| How many codes and password tries? | **3 codes per 10 minutes, email and SMS together, and 5 tries of the current password per minute**, for each user. | One simple rule; stops guessing. |
| Does the owner hear about changes? | **Yes.** The old email address gets a short notice when the email, phone or password changes. | The owner notices a thief. |

### Security and login pages: BR-01, BR-03, BR-04, BR-31, BR-32 (2026-12-14)

| Question | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|
| When does an old access token stop after a password change? | **At once**, with a version number in each token. The token itself still works 15 minutes. Other options: accept 15 minutes, or shorter tokens. | A thief is out immediately. The cost is one small query per request. |
| Limit for guessing the password of one account? | **10 wrong logins per 15 minutes for each phone number**, in addition to 5 per minute per IP | An attacker can have many IP addresses. The cost: a stranger can block the login of a phone number for up to 15 minutes. |
| How many code emails can one address get? | **5 per hour, from all accounts together** | Nobody can flood a stranger with our emails. |
| Which names are allowed? | **Letters of every language, spaces and `. ' -`** | Bangla names work, but links and messages do not fit. |
| What happens to the limits when Redis is down? | **They are counted in the memory of the server.** Everything else still works (BR-31). | Breaking Redis must not switch off the protection. |
| What if a page refreshes the login twice at the same moment? | **The cookie that was just replaced works 10 more seconds** (built with the login pages) | Otherwise two open tabs would look like a thief. |
| What does a new user see after registering? | **They are logged in and see the page for the email code** | One step less. |
| What do organizer, counter staff and TTE see until their portals exist? | **A simple protected "coming later" page** | The role check is visible now. |
| Someone registers with the phone number or NID of another person? | **Accepted risk** | We have no real SMS or NID service (BR-01, BR-03). |

### Database rules and the admin: R1.5, BR-49 (2026-12-15)

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| Does the database check user data too? | **Yes**: name, email, phone, NID and "this is a bcrypt hash" | A bug in our code cannot store wrong data. |
| How many admins? | **One.** The database refuses a second one. | Fits the fixed admin role. |
| Can the demo admin become a real one later? | **Yes.** In the app: name, email, phone and password can change (the pages come in part 3). For a new online database: put the real values into the server's settings before the first seed. The NID stays fictional. | Real values never go into Git or the README (BR-49). |
| When are the other database tasks done? | **In P8 and P9.** They are free: DB2 to DB6 in `REQUIREMENTS_TRACE.md`. | They matter only online. |

### Logout in all tabs: BR-04 (2026-12-15)

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| What happens to other open tabs after a logout? | **They are logged out at once.** The server refuses the old access token, and the tabs tell each other. Other devices stay logged in. BR-04 itself does not change. | Before, another tab could work up to 15 more minutes. |

### Search and online sales: BR-12, BR-17, BR-35 (2026-12-14)

| Question | Choice (Sakib, 2026-12-14) | Reason |
|---|---|---|
| Until when can a ticket be bought online? | **Until 30 minutes before the train leaves the passenger's boarding station.** | A hold and its payment last at most 10 minutes (BR-09). Nobody is still paying when the train leaves. |
| Which dates can be picked? | **A calendar with only the dates on sale: today and the next 10 days.** | Nobody picks a date that has no tickets. |
| A train runs on this date, but this journey cannot be bought now. What does the search show? | **The train, with the tag "No seats available".** This is also so for a middle part of a route more than 48 hours before (BR-17, BR-20) and for trains that close in less than 30 minutes. | If the train were hidden, people would think that it does not run. |
| Trains of today? | **Only trains that have already left the passenger's station are hidden.** A train whose online sale has closed, but which has not left yet, is shown with the tag. | Same reason. |
| Must people choose a coach class? | **Yes.** The results still show the fare and free seats of every class. The chosen class opens first on the seat map (P4), and people can change the class there. | Same steps as in the seat layout screenshots. |
| Which classes can be chosen? | **A dropdown that opens only after From, To and the date are chosen. It lists only the classes that run on this route on this day.** | Nobody can choose a class that does not exist there. |
| Some trains on the route do not have the chosen class. What do they show? | **They are shown with "This class is not on this train", and with their other classes and fares.** | People see every train, and can take another class. |
| Last searches of a guest who logs in? | ~~They stay in this browser.~~ **Replaced on 2026-12-15:** guests cannot search any more. | See "Seat booking" below. |

### Sales opening and seat layout: BR-17, BR-44 (2026-12-15)

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| When does the sale of a train open? A) All trains of a day together at 00:00, 10 days before. B) Each train at its own departure time (the old BR-17), with a text "Sale opens today at 15:00". C) The calendar shows only 9 days. | **A.** The day is the journey date at the passenger's boarding station, the same date as in the calendar. The 48-hour rule and the 30-minute rule do not change. | Every day in the calendar really has tickets. Before, train 703 of 25 December had no seats until 15:00 on 15 December. |
| Can people see the seat layout before bookings exist? | **Yes, only to look at.** It opens on the chosen class, and a click on another class changes it. It shows no free or booked seats, and a text says so. Colours and choosing a seat come in P4. | People know the coach before they book. P4 uses the same layout. |

### Seat booking: BR-02, BR-08, BR-09, BR-13, BR-35 (2026-12-15)

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| When does a hold start? | **When the user clicks "Continue" with all chosen seats**, not at every click on a seat. | One clear clock for all seats. |
| How long does it last? | **8 minutes. Starting the payment adds 2 minutes to the time that is left, only once** (6:00 left becomes 8:00). Before: 15 minutes in total. **Corrected by Sakib on 2026-12-15:** I had understood "10 minutes from the start of the payment". | 15 minutes block a seat too long. "Once" means: after a failed payment, the old end stays, so nobody can keep a seat forever. |
| Can a user have several holds at the same time? | **Yes, but only on the same trip** (same train, same date). A hold on another trip gets 409 while the first one is active. The limit of 4 tickets per day (BR-08) counts them all. | Nobody blocks seats on many trains. Tickets that are already paid do not stop a hold on another train. |
| Who can see the seat map? | **Only logged-in users.** | Sakib's choice. |
| Who can search for trains? | **Only logged-in users.** This replaces the rule of P3, where guests could search. Guests are sent to the login and then back to their search. The list of last searches in the browser of a guest is removed. "Train information", the list of stations and the class descriptions stay public. | Sakib's choice, asked again because it changes P3. |
| When are the trips of a new day created? | **One day early: 12 days instead of 11.** The last day cannot be searched before its sale opens at 00:00. | The trains are there at the second when the sale opens. |

### Booking pages: BR-09, BR-15, BR-25, BR-29, BR-37 (2026-12-15)

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| Where do people choose seats? | **On an own page**, not inside the results list. | More space on a phone, and reload and the back button work. |
| Somebody else takes a seat that I have chosen, before my hold. | **A pop-up** names the lost seats and asks: "Continue with the remaining seats" or "Select seats again". | The user decides, not the page. |
| Can one booking have seats of different classes? | **No. One class, but several coaches of it** (BR-25 stays), for example JA-55 and NEO-55. Changing the class clears the chosen seats, with a message. This replaces Sakib's first idea that each class remembers its seats. | One booking, one class, one clear price. |
| When is the seat of an ended hold free again? | **At once.** Every check compares the end with the clock of the server. A timer tells open seat pages 1 to 2 seconds after the end. The job every minute stays as a safety net. | Sakib's rule: follow the design of big ticket sites. No extra work for the database. |
| Payment started in the last second of the 8 minutes? | **The request must reach the server before the end.** At exactly 8:00 it is refused. The button disappears 5 seconds before the end. | The clock of the server decides, not the clock of the user. |
| **For P5:** how long is the payment page open? | **Until 1 minute before the seats are free again.** This minute is for the confirmation. | Fewer payments come too late. |
| **For P5:** the confirmation comes after the end? | If the **same seats are still free: confirm.** If not: **full refund** (BR-15). A job also asks the payment service about open payments. | Nobody pays without a seat or a refund. |

### Limits and rules for P5: BR-09, BR-15, BR-32 (2026-12-15)

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| Limits that the test report asked for? | **10 open seat pages (live connections) for one user, and 120 new access tokens per minute for one IP address** (Sakib, 2026-12-16; before: 30). | Nobody can use up the memory or the database. The second limit must be checked in P9: in a very large network with one IP address, a page load over the limit looks like a logout until the next reload. |
| **For P5:** one user holds the same seats again and again without paying? | **A waiting time for this train: 5 minutes after the first unpaid hold, and longer after each further one.** The steps are in the table "Payment" below. | Nobody can block a train without paying. |
| **For P5:** how do we stop a double payment? | **An idempotency key** for "start payment" (from our page), **and** the transaction number of the payment service, unique in the database, for its confirmations. | The key stops a double click. The payment service does not send our key, and it may send one confirmation twice. |

### Payment: BR-09, BR-11, BR-15, BR-32, BR-37 (2026-12-15)

Sakib approved part 1 of P5 on 2026-12-15 ("approved and go with your recommendation"), and wants it to work like the payment of well-known ticket sites.

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| How long is the waiting time after an unpaid hold? | **5, 10, 20, and then always 30 minutes**, for one user and one trip (one train on one date). The time counts from the end of the last unpaid hold. | Short for an accident, long for somebody who blocks seats. |
| When does the count go back to zero? | **After a paid ticket on this trip, or after 2 hours without an unpaid hold.** | An honest user is never blocked for long. |
| Does "Release seats" count as unpaid? | **Not within 2 minutes after the hold, at most 3 times per trip and day** (day in Bangladesh). Every other release counts. | A wrong seat costs nothing. But nobody can hold, release and hold again without an end. |
| What never counts as unpaid? | A hold whose payment could not start because **our payment service failed**, and a hold whose **money arrived too late**. | It was not the fault of the user. |
| How often can one booking be paid? | **Once.** The database allows only one successful payment per booking. Any further one gets a **full refund**. | Nobody pays twice. |
| How do we stop a double payment? | **Three guards:** an **idempotency key** for "start payment"; one open payment per booking, so a second tab goes to the same payment; and the **number of the payment service**, unique in the database. | The key stops a double click. The payment service does not send our key, and it may send one confirmation twice. |
| When do we believe that somebody has paid? | **Only after our server has asked the payment service.** Number, amount and currency must be the same as ours. A message from outside is only a reason to ask. | A message can be false. |
| How long is the payment page open? | **Until 1 minute before the seats are free again.** Example: 6:00 left, the click adds 2 minutes, so the seats are kept for 8:00 and the page is open for 7:00. A second try gives no new time, and cannot start in the last minute. | Time for the confirmation. |
| The payment fails, or the user cancels it? | The seats stay held until the same end, with "Try again" (BR-15). | Like big ticket sites. |
| The money comes after the end? | **The same seats are still free and the train has not left: the booking is confirmed.** (After the train has left: always a full refund. Confirmed by Sakib on 2026-12-15.) It takes the seats, the daily tickets and the seats of the station again, with the same checks as a hold. One check says no: **full refund**. | Nobody pays without a seat or a refund. |
| The user has released the seats, and then pays in another tab? | **Full refund.** | A released booking stays released. |
| No confirmation comes? | **A job asks the payment service every minute.** After 24 hours without a payment, it stops. | Messages can get lost. |
| What happens with a refund in P5? | It is **saved and shown** ("Your refund is on its way"). The simulated payout comes in P7 (BR-41). | The refund rules are one task of their own. |
| Which payment service? | **Part 1: our own test page,** clearly marked as a test. **The server refuses to start with it in production.** Part 2: the sandbox of SSLCommerz. No real money in both. **Changed by Sakib on 2026-12-15: SSLCommerz and shurjoPay,** see the next table. | The tests must not depend on another company. |

### Payment companies: BR-11, BR-15 (2026-12-15, P5 part 2)

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| Which companies? | **SSLCommerz and shurjoPay, both as sandbox.** The user chooses under "Pay with". Alternatives: only SSLCommerz (its sandbox was down on this day), or only one other company. | Like big ticket sites. If one company is down, the other one works. |
| Which ones does the user see? | **Only companies that have settings in `.env`.** Our own test page is there in development and CI, never in production. | Nobody clicks on something that cannot work. |
| Which data of the user do we send? | **What a real project sends:** name, email and mobile number of the logged-in user, and for shurjoPay the IP address (its server needs it). Never the NID. The required address is a fixed text. Not written into logs. | Sakib wants to learn it for real projects. Less data is safer. |
| The company says "paid, but risky"? | **No ticket, full refund** (`RISKY_PAYMENT`). While there is time, the user can try another card. | The card may be stolen. |

Details that follow from these rules, chosen by me and shown to Sakib in the report:

| Question | What the code does | Reason |
|---|---|---|
| The user changes the company while a page is still open? | We ask the first company. Nobody has tried to pay: it is closed, and the other page opens. Maybe paid, or no answer: **refused**, "do not pay twice". | Two open pages could take the money twice. |
| How long do we look for money after "failed" or "cancelled"? | **1 more hour**, every minute. | One payment can have several tries at the company. |
| Live addresses? | **The server refuses them.** | Real money must never move in this project. |

### Tickets: BR-26, BR-28, BR-32 (2026-12-15, P6 part 1)

Sakib approved part 1 of P6 on 2026-12-15 ("everything use ur recommendation and i approved").

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| What does "My bookings" show? | **Paid tickets, and bookings whose money goes back.** Seats that are not paid yet are only a message on top, "Complete your payment", with the time left. Released and expired holds are hidden. Alternative: show everything. | Big ticket sites do the same. The hidden ones **stay in the database**: the waiting time (BR-32) counts them, and a late payment (BR-15) needs them for the refund. |
| Which order? | **Upcoming: the next train first. Past and refunded: the newest first,** 10 at a time with "Show more". Alternative: newest first in both, as R21.3 said before. | The next journey is the one that people look for. |
| What is the name of the ticket code? | **PNR.** It is the random 10-character code of BR-26, without 0, 1, I and O. | People know this word from the railway. |
| What is in the QR code? | **A link to the page "Verify ticket" with the PNR.** The page fills in the PNR and checks it by itself. Alternative: only the code. | Every phone camera can open a link. No scanner in our website is needed. |
| How many QR codes? | **One for each booking,** with all its seats. | All seats use the name of the buyer (BR-14). |
| What does the check say? | **Real** (with the ticket), **real, but the journey is over** (with the ticket), **cancelled**, **cancelled and refunded**, or **fake** (there is no such PNR). The journey is over from the scheduled arrival. | Sakib: "if ticket was refunded then it will say ticket was cancel like that". |
| Who sees the name of the passenger? | **Every logged-in user who has the PNR.** NID and phone show only the last 4 digits. A guest logs in first, and then comes back to the same check. Alternative: only staff. | The name can be compared with an ID card. |

Details that follow from these rules, chosen by me and shown to Sakib in the plan or the report:

| Question | What the code does | Reason |
|---|---|---|
| How often can one user check? | **30 times per minute** (BR-32). | Enough at a train door, and too few to guess. |
| An email cannot be sent? | The ticket stays valid. **5 more tries: after 1, 5, 15, 60 and 240 minutes.** Then the email is marked as failed, with the reason. | A mail server can be down for some hours. |
| What is in the email? | PNR, train, times, seats, price and a link to the ticket. **No NID and no phone.** | Emails get forwarded. |
| Standing tickets? | They come in P8. The answer of the check already has a **type for each place** (`SEAT` now, `STANDING` later). | The page and its address stay the same. |

### Feedback and train rating: BR-27, BR-30 (2026-12-15, P6 part 2)

Sakib chose the recommended answers on 2026-12-15 ("for part 2 use ur recommendation").

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| Must the passenger log in to rate? | **Yes.** The link in the email opens the login first, and then the form. Alternative: a secret link that works without a login. | An email can be forwarded. Nobody else can rate in your name. |
| One rating for what? | **One for each booking,** also when it has 4 seats. Alternative: one for each seat. | All seats belong to one account (BR-14), so one person cannot count 4 times. |
| Until when? | **30 days after the arrival** at the station of the passenger. | After that, people do not remember the journey well. |
| Who reads the texts? | **Only the ADMIN** reads reviews and complaints. Everybody else sees the average and the count. Alternative: public reviews. | Public texts need somebody who checks them first. |
| Tickets that were paid before this version? | **Only journeys that are not over** get the feedback email. | Nobody gets an email about an old journey. |

Details that follow from these rules, chosen by me and shown to Sakib in the plan or the report:

| Question | What the code does | Reason |
|---|---|---|
| The ticket is cancelled, or the journey is already rated? | **No feedback email.** It is checked when the email must go out. | The email waits for days, and much can happen. |
| The user changes the email address before the journey? | The waiting emails **go to the new address.** | The old mailbox may belong to somebody else by now. |
| How long can the texts be? | **1,000 letters** for the review and 1,000 for the complaint. Stars are not required when there is a text. | Enough for a problem, too short to fill the database. |
| What does the passenger see after sending? | The own **stars**, not the texts. | The texts are only for the admin. |
| What does the admin see? | Stars, texts, train, journey, name and PNR, the newest first, **20 at a time.** Filters: one train, only with a complaint. | Enough to find the ticket and to answer. |

### Emails in the app, and feedback from past tickets (2026-12-16)

| Question | Choice (Sakib, 2026-12-16) | Reason |
|---|---|---|
| Where can users read their emails? | **On the page `/email`.** It has every email that the app has sent to this user, like `/sms`. | Nobody has to search in the mailbox. |
| How old may they be? | **Only the last 3 days** (Sakib: "2/3 days"). Older emails stay in the database, but the page and the API do not show them. | The page stays short. |
| What about people who miss the feedback email? | **"My bookings" has "Rate this journey" and "Make a complaint"** at each past ticket. | The email is not the only way. |

Details, chosen by me and shown to Sakib in the report:

| Question | What the code does | Reason |
|---|---|---|
| Does the page show verification codes? | **Yes, since 2026-12-16** (see "Emails and SMS stay in the app"). Before: **No.** The email is in the list, but the code is hidden. The code is not saved as text in the database either. | The code proves that the mailbox belongs to the user (R1.3). If the website showed it, everyone could verify the address of a stranger. |
| Emails that failed or wait? | **Not on the page. Changed by Sakib on 2026-12-16** (before: both were shown). Only emails that were really sent are in the list, like in a real mailbox. | Waiting emails are a matter of the app, not of the user. |
| Emails from before this version? | They are **not on the page.** | Their text was never saved. |
| The user changes the email address? | The list **stays.** It belongs to the account, not to the address. | It is the history of the user. |
| Rating and complaint for the same journey? | **One form, sent once** (BR-27). After "Make a complaint", the complaint is the first field. | One feedback for each booking. |

### Cancellation and refunds: BR-38, BR-40, BR-41 (2026-12-16, P7 part 1)

| Question | Options | Choice (Sakib, 2026-12-16) | Reason |
|---|---|---|---|
| The limits of 48, 24, 12 and 6 hours count until which moment? | A) the departure at the passenger's own station. B) the departure at the **first station of the train** | **B.** The page says it: "Times are counted from the train's departure from ... at ..." | One moment for everybody in the train. The document speaks about the departure of the train. |
| Can a user cancel one seat of a booking? | A) always all seats. B) single seats | **A** | One ticket, one PNR, one refund. |
| The minimum deduction (40, 30 or 25 taka) is for what? | A) each seat. B) the booking | **A** | Each seat is one ticket with its own fare. |
| A limit is crossed while the user types the code? | A) cancel with the smaller refund. B) cancel nothing, show the new amount, ask again | **B** | Nobody gets less than the page has promised. |
| When is the simulated refund paid? | A) by itself after about 10 minutes. B) with a button of the admin | **A.** The page says that it is a simulation, and that it takes up to 8 working days in real life. | No work for anybody, and easy to try. |
| How old may messages on `/sms` be? | A) like `/email`: 3 days. B) all | **A** | Both pages work in the same way. |

Example: SHOVAN, 351 taka + 20 taka service charge = 371 taka.

| Time before the departure | Deduction | The user gets back |
|---|---|---|
| 48 hours or more | 10% = 35.10 | 315.90 |
| 24 to 48 hours | 25% = 87.75 | 263.25 |
| 12 to 24 hours | 50% = 175.50 | 175.50 |
| 6 to 12 hours | 75% = 263.25 | 87.75 |
| less than 6 hours | not possible | 0 |

Details, chosen by me and shown to Sakib in the report:

| Question | What the code does | Reason |
|---|---|---|
| Which code? | Like for a new phone number: 6 digits, 10 minutes, 5 tries, 3 codes in 10 minutes (BR-32). It works only for this one ticket. | One set of rules for all codes. |
| Does the ticket count for the limit of 4 after a cancellation? | **No.** The seats, the quota of the station and the daily count all come back. | The same as for a released hold. |
| Is the ticket email sent when the ticket was cancelled before? | **No.** Only the email about the cancellation goes out. | A cancelled ticket must not look valid. |
| Two refunds for one booking (paid twice, and then cancelled)? | Both are paid. The email about the payout comes once (R11.4). | Each type of email goes out once for a booking. |

For P8: the purchase page must say "not refundable" **before** somebody buys a ticket for a holiday train (R22.10), and counter tickets get their own refund at the counter (R22.8).

### The railway cancels a whole train: R22.11 (2026-12-16, P7 part 2)

| Question | Options | Choice (Sakib, 2026-12-16) | Reason |
|---|---|---|---|
| Does the service charge of 20 taka go back too? | A) yes, everything. B) only the fare | **A.** 371 of 371 taka | It is not the fault of the passenger. (When the passenger cancels, the service charge stays: R22.7.) |
| Who can cancel a train? | A) the admin now, the organizer later with the same code. B) wait for P8 | **A** | It works now, and P8 adds only a page. |
| Until when? | A) until the train leaves its first station. B) also later | **A** | After that, some people have already travelled. |
| Can the admin undo it? | A) no, the page warns first. B) yes | **A** | The money is already on its way, and the seats are free. |
| What does the search show? | A) the train in grey with "Cancelled by the railway". B) the train is gone | **A** | Passengers see what has happened, and do not search again and again. |

Details, chosen by me and shown to Sakib in the report:

| Question | What the code does | Reason |
|---|---|---|
| Holiday trains (BR-40)? | Also 100% back. | "Not refundable" is only for passengers who change their mind. |
| A ticket that the passenger had cancelled before, with a deduction? | Stays as it is. | That refund is finished. |
| Unpaid holds? | They end. The user can book another train at once. | BR-32 (waiting) is only for people who do not pay. |
| Money that arrives after the cancellation? | Goes back in full, with the reason "cancelled by the railway". | No ticket can be given any more. |
| The limit of 4 tickets per day? | The tickets do not count any more. | The same as for every cancellation. |
| How does the passenger hear about it? | Email and simulated SMS, with the reason. No "How was your journey?". | |

### Holiday trains and XTRA coaches: BR-10, BR-40, BR-43 (2026-12-16, P8)

Decided by Sakib on 2026-12-16. This replaces the old meaning of BR-40 (a holiday mark on a trip that already exists).

| Question | Choice (Sakib, 2026-12-16) | Other options |
|---|---|---|
| What is a holiday train? | **A new train that is not in the data.** The organizer chooses the route, the classes, the number of coaches and the period. After the period, it is gone. | A mark on a normal train |
| What is an XTRA coach? | **One more coach of one class on a train, for a day or a period**, when there are many passengers. | |
| Which tickets cannot be cancelled by the passenger? | **Tickets for a holiday train, and tickets for a seat in an XTRA coach.** Normal seats on a normal train can be cancelled. | Only holiday trains; all new tickets of a train with an XTRA coach |
| Does a holiday train cost more? | **Yes, also + 20% / + 30% (BR-43).** | The normal price |
| How does the organizer set the route and the times of a holiday train? | **Copy an existing train**, change the start time and take out stations. The other times move by themselves. | Type everything by hand |
| Who gives a holiday train its number? | **The system, from 901 to 999.** The organizer types only the name. | The organizer |
| Can a holiday train be removed before the period ends? | **Yes, on every day without passengers.** On a day with passengers, the organizer must cancel it, and everybody gets 100% back. | Only cancel |
| How many XTRA coaches? | **At most 5 for one train on one day**, all classes together. | No limit |
| Can an XTRA coach be removed? | **Always, while nobody has booked or is holding a seat in it.** Days of the period with passengers keep the coach, the other days lose it. | |
| What does the search show? | **XTRA coaches have their own line**, with their own price. | One line with "from ৳371" |
| Which trains can an organizer change? | **All trains.** | Only some trains |

Proposed by me and confirmed by Sakib on 2026-12-16:

- One booking has normal seats or XTRA seats, never both, because they are separate lines.
- The organizer can add and remove until the train leaves its first station.
- More than 48 hours before departure, XTRA seats have their own station quotas (BR-18), separate from the normal seats of the class.
- One period has at most 30 days.

Holiday trains, decided by Sakib on 2026-12-16 (P8 part 2):

| Question | Choice (Sakib, 2026-12-16) | Other options |
|---|---|---|
| Can a holiday train get XTRA coaches? | **No.** Its seats already cost the XTRA price. For more passengers, the organizer creates a second holiday train. This is an exception to "all trains". | Yes, with the same price |
| Does it run on the weekly off day of the copied train? | **Yes, on every day of its period.** | No |
| How many coaches? | **1 to 21 in total.** 21 is the size of a normal night train (BR-42). | No limit |
| Does "Train information" show it? | **Yes, with the label "Holiday train" and its period, until the last day.** | Only the search |
| Berth coaches? | **Only if it is a night train with its new times (BR-16).** | |
| The name? | **The organizer types it in English and in Bangla.** | |
| Is a number used again? | **No.** So an old ticket never shows the wrong train. 99 holiday trains in total. | |
| Can it be edited? | **No.** The organizer removes it and creates a new one. | |

- A holiday train is a copy of a **normal** train. At least 2 of its stations stay, in the same order.
- The distances start again at 0 at the first station that stays. The fare uses the new route (BR-24).
- The 20% or 30% is added once (BR-43), in the order of BR-24.

### Ticket counter: BR-06, BR-08, BR-39 (2026-12-16, P8 part 3)

| Question | Choice (Sakib, 2026-12-16) | Other options |
|---|---|---|
| Does a counter ticket cost the 20 taka service charge? | **No. "The 20 taka is only for online users."** Train 701, CGP to DAC, SHOVAN: 351 taka at the counter, 371 taka online. | The same price everywhere |
| Until when does the counter sell? | **Until the train leaves the station of the customer.** | 30 minutes before, like online |
| Does the counter have its own seats? | **No. All seats are shared with the website,** with the same sale rules (BR-17 to BR-20). | A fixed part for the counter |
| How does the customer prove that the ticket is theirs? | **The PNR of the printed ticket and the full NID. Both must fit.** | Also a code by SMS |
| The railway cancels the train. How does the customer get 100% back? | **In cash at the counter. The refund waits until staff has paid it.** | Marked as paid after 10 minutes |

**The limit of 4 tickets is one limit for each NID and day, for the website and the counter together** (Sakib, 2026-12-16). Who has bought 4 online gets none at the counter, and the other way round. Also 2 + 2, and also when both are bought at the same moment.

Proposed by me and confirmed by Sakib on 2026-12-16:

- Cash only. One sale is one train, one class and one customer. The NID of the customer counts for all seats, for example for children.
- The same refund rules as online (BR-38), for the whole ticket. Holiday trains and XTRA coaches: no refund, and staff sees it before the sale.
- Online tickets are refunded only online, counter tickets only at the counter (R22.8).
- No 8-minute hold: the seats are sold with one click.
- Every staff member can sell for every station at every time, and refund every counter ticket.
- A counter ticket is not in "My bookings", also when the NID has an account.
- No emails and no feedback request. When a train is cancelled, a simulated SMS is saved.
- After the sale, NID and phone show only the last 4 digits. The admin page shows only the first letter of an email address.

Details, chosen by me and shown to Sakib in the report:

| Question | What the code does | Reason |
|---|---|---|
| An NID has 13 or 17 digits? | Both count as **one person.** The 17 digits are the year of birth and then the 13 digits. | Otherwise one person could buy 4 + 4 tickets. |
| A person has an old NID (13 digits) and a new smart card (10 digits)? | They count as **two.** The numbers have nothing in common, and only the NID server of the government knows both. | Not possible in this project. |

### Standing tickets: BR-21, BR-22, BR-23 (2026-12-15, for P8)

Sakib changed these rules on 2026-12-15. They replace "only when SHOVAN is sold out", "50% + 20 taka" and "the upgrade is free". Built in P8 part 4 (2026-12-16). The details are in "Details of standing tickets" below.

| Question | Choice (Sakib, 2026-12-15) | Reason |
|---|---|---|
| When can you buy one? | **Also while SHOVAN seats are free, but only from 1 day before the journey.** | Standing tickets are for people with little money. |
| What does it cost? | **50% of the SHOVAN fare without the service charge, at least 60 and at most 120 taka. Then + 20 taka service charge.** | It must stay cheap, also for long journeys. |
| Where can you buy one? | **At the counter and online.** | |
| How many? | **At most 5 for each SHOVAN coach** (as before), and **one for each person.** | |
| What does the change to a seat cost? | **50 taka, always the same.** | |
| When can you change? | **Only while the train is running.** | Otherwise a seat CGP → DAC would cost 140 + 50 = 190 instead of 371 taka, and nobody would buy a normal seat. |
| Into which seat? | **Only SHOVAN, and only a seat that nobody has booked for the rest of the journey:** it was free from the beginning, or its passenger has reached the destination and nobody booked it after that. | Nobody loses a seat. |
| How? | **The passenger gets a link by email and SMS and changes online, or the TTE does it for any standing passenger.** | |

What the new price means for the 122 trains: the half fare is never below 61 taka, so the minimum is never needed. 68% of all journeys reach the maximum of 120 taka. Example: train 701 CGP → DAC: 50% of 351 = 176 → 120, + 20 = **140 taka**.

### Details of standing tickets: BR-21, BR-22, BR-23 (2026-12-16, P8 part 4)

| Question | Options | Choice (Sakib, 2026-12-16) | Reason |
|---|---|---|---|
| When are they sold? | A) from 00:00 (Bangladesh time) on the day before the journey. B) from exactly 24 hours before | **A** | The same for all trains of a day, and easy to remember. The day counts at the station of the passenger. Online, it ends 30 minutes before the train leaves this station. At the counter, when it leaves. |
| What does "one for each person" mean? | A) one for each NID on one train and day. B) one for each NID and purchase day | **A** | After cancelling, the person can buy again. |
| No 20 taka at the counter for them too? | A) yes: 60 to 120 taka at the counter, 80 to 140 online. B) + 20 everywhere | **A** | "the 20 taka is only for online users" (Sakib) |
| Can they be cancelled? | A) like a SHOVAN seat. B) no | **A** | They are always sold less than 48 hours before, so the minimum deduction is 40 taka. From 120 taka, 80 go back (24 to 48 hours before), 60 (12 to 24 hours) or 30 (6 to 12 hours). |
| In which SHOVAN coaches? | A) normal and holiday trains, no XTRA coaches. B) also XTRA coaches | **A** | One train has one standing price and one refund rule. On a holiday train, the half is taken from the higher fare, and there is no refund (BR-40). |
| How are the 50 taka for the change to a seat paid? (part 5) | A) online, or in cash to the TTE (simulated). B) only to the TTE | **A** | Both ways of changing then have a way to pay. |

Also approved by Sakib on 2026-12-16 with the plan:

- At most 5 standing passengers are in one coach **at the same time**. When somebody gets off, the place is free for the rest of the way.
- A standing ticket is its own booking with 1 ticket. It is never mixed with seats.
- The same NID can also have seats on this train, for example for the family. All tickets count for the 4 per day (BR-08).
- The system chooses the coach with the fewest standing passengers.
- The normal rules for holds also count: holds on only one train, and the waiting time after unpaid holds (BR-32).
- Before the payment, the page says clearly that there is no seat.
- The organizer cannot remove a day of a holiday train that has standing passengers.

Proposed by Claude, and not objected to by Sakib when part 4 was accepted (2026-12-16):

- When a payment comes too late (BR-15), the passenger gets a place only in the same coach. If it is full, all the money goes back.
- The payment companies get the text "tickets: 2" in place of "seats: 2".

### TTE and the change to a seat: BR-07, BR-22, BR-26 (2026-12-16, P8 part 5)

| Question | Options | Choice (Sakib, 2026-12-16) | Reason |
|---|---|---|---|
| Who gets the seat when people pay online? | A) the first click holds it for 5 minutes to pay. B) the first payment wins, the others get their money back | **A** | Nobody pays for nothing. It works like the normal seat hold. |
| How long is an offer open? | A) until somebody takes the seat, or it is no longer free up to the destination. B) 5 minutes | **A** | On a train, people read a message late. This replaces the 5 minutes of BR-22. |
| Who can press "Arrived"? | A) every TTE, for every train. B) the organizer gives each train a TTE | **A** | Less pages and rules. |
| From when can it be pressed? | A) from the time in the timetable, or later. B) at any time of the day | **A** | One wrong click must not start the cheap change too early. |
| Which passengers can the TTE see? | A) all of the train, seat by seat, with hidden NID and phone, and a search by PNR. B) only one, after typing the PNR | **A** | The TTE must find the standing passengers. |
| Can the new seat be in an XTRA coach? | A) no. B) yes | **A** | XTRA seats cost 20% more. |

Also approved by Sakib on 2026-12-16 with the plan:

- The change always costs 50 taka, without the 20 taka service charge.
- It starts when the train has left its first station, and only for passengers who are on the train now.
- The seat must be free from the current station to the destination of the passenger.
- It stays one ticket with the same PNR, and counts as one for the 4 per day (BR-08).
- The system chooses the seat. It looks in the coach of the passenger first.
- A passenger gets at most one message for each station, and only when a seat is free for them.
- Only the next station can be pressed. The TTE cannot skip one or go back, and the page asks first.
- A customer of the counter has no account. They get only the SMS, and pay the TTE in cash.
- When the 50 taka come too late and the seat is gone, all 50 go back. The standing ticket stays.
- The TTE sees the cash that they took today.
- When nobody presses "Arrived", there are no offers for this train.

**Added while building (2026-12-17).** Sakib kept the first one. The other two are replaced by the correction below:

- After a hold without a payment, the passenger waits 5 minutes before they can hold a seat again. Otherwise somebody could click every 5 minutes and sit there for free. They can still pay the TTE.
- The list of the TTE shows trains from 2 hours before the start until 3 hours after the planned end. A train that has reached its last station is not in the list any more.
- The pages also show where the train should be by the timetable (idea of Sakib, 2026-12-17). It is only information. Free seats and messages still start only when a TTE presses the button (answer 4A).

### Correction: the timetable moves the train (Sakib, 2026-12-16, after P8 part 5)

Sakib tried part 5 and changed it. **This replaces** the button "Arrived" (who, when, next station only), the messages about a free seat, and the times of the train list in the section above.

| Question | Choice (Sakib, 2026-12-16) | Reason |
|---|---|---|
| Who moves the train? | The timetable in the database, by itself. There is no button. The pages show "Current stop" and "Next stop" | The TTE sees every running train, and has nothing to press. |
| Which messages go out? | Email and SMS after the change is done. No message that a seat is free. **Changed by Sakib on the same day: see "Messages when a seat is free"** | A standing passenger looks in "My bookings", or asks the TTE. |
| Which trains does the TTE see? | From the planned start at the first station until the planned arrival at the last one | Only running trains. |
| Holding a seat online | 5 minutes to pay. After a hold without a payment, 5 minutes of waiting | Nobody can keep a seat for free. |

The details:

- **The seat must be free from the next stop** to the last stop of the passenger. While the train stands at a stop, it must be free from this stop. Between two stops, the old passenger may still sit there.
- So on the last part of a journey, no change is possible. A train without a stop in between has only this last part.
- **Online:** the system chooses the seat, own coach first.
- **With the TTE:** they find the passenger by NID, by PNR or in the list, choose a free seat, and take 50 taka in cash.
- The passenger gets an email and an SMS with the new seat. A customer of the counter has no account, so they get only the SMS.
- A real train can be late, but the system does not know it. This is fine for a simulation.

### Messages when a seat is free: BR-22 (Sakib, 2026-12-16, after the correction)

Sakib wants an email and an SMS when a seat is free, so nobody has to look at the website all the time. **This replaces** "No message that a seat is free" in the correction above.

- After the train has left a stop, the system looks at every passenger who stands. It sends a message when a normal SHOVAN seat (no XTRA coach) is free from the next stop to their last station.
- When a seat gets free only later on the way to the next stop, the message goes out then.
- **One email and one SMS for each journey** (Sakib, 2026-12-16; before, it was one for each stop). Who has got it can look again in "My bookings". A customer of the counter has no account, so they get only the SMS.
- The message holds no seat and names no seat. The first one who takes it gets it.
- No message goes out when no seat is free, when the passenger gets off at the next stop, when they have a seat, or while they are paying for one.

### Emails and SMS stay in the app: BR-01, BR-28 (Sakib, 2026-12-16, P9)

Sakib: "u do not need to send user real email or sms". **This replaces** Brevo and Gmail in BR-28.

| Question | Choice | Reason |
|---|---|---|
| Does the app send real emails or SMS? | **Never, also online.** Every email is on the page `/email` and every SMS on the page `/sms`. Both have a link in the header. | It is a learning project. No mail company, no password, and no email to a stranger. |
| Where does a new user find the code? | **In a pop-up** after the registration and after "Send a new code", **and on the page `/email`.** | The user needs it before anything else works. |
| Other codes (new email, new phone, cancel a ticket)? | **Only on `/email` and `/sms`.** No pop-up. | My reading of "when creating account" (Claude, 2026-12-17). |
| Ethereal on the own PC? | Still possible, but not needed. The server accepts no other mail server, and online none at all. | Ethereal never delivers an email. |

**What we lose:** the code does not prove any more that the address belongs to the user. Anybody can register with the address of somebody else. This is fine here, because no email goes out. Before a real use, the pop-up must go away and a mail company must come.

### Safe on the internet: BR-32 (Sakib, 2026-12-16, P9 part 1)

| Question | Choice | Reason |
|---|---|---|
| Limits for one IP address? | **20 logins per minute, 30 new accounts per hour, 120 new access tokens per minute.** 10 wrong logins in 15 minutes for each phone number stays. Alternative: keep 5, 10 and 30. | Many phones of one mobile company share one address. The limit for each phone number still protects every account. |
| Logs? | **An own small file** (`lib/logger.js`). Alternative: the package `pino`. | Enough here, and nothing more to update. |
| How does the server know the real visitor? | Vercel sends a **secret** with every request. Without it, the server does not believe the address (idea of Claude, approved by Sakib). | Otherwise anybody could invent a new address for each request. |
| An old open tab after a new version? | A message with the button **"Reload"** (idea of Claude, approved by Sakib). | Otherwise the screen would be empty. |

### Load test and security test: BR-33 (Sakib, 2026-12-16, P9 part 2)

| Question | Choice | Reason |
|---|---|---|
| When is the load test passed? | **95 of 100 searches below 800 ms, 95 of 100 holds below 1 second, less than 1% errors, no seat sold twice.** Alternative: 300 ms for both. | The PC has 4 GB of memory for the server, the database and k6 together. |
| Where does it run? | **Only on the PC of Sakib, when he starts it.** Alternative: also on GitHub. | GitHub machines are not always equally fast. |
| What happens with security problems? | **Serious and medium ones are fixed at once.** Small ones are in the report, and Sakib decides. | |

**One limit for each user (2026-12-17).** Sakib wanted a general limit for each logged-in user. The number is my idea, approved by Sakib on 2026-12-17: **300 requests in a minute**, all pages together. Alternatives: 120 is too few for somebody with two busy seat pages; 1,000 stops almost nothing.

**The TTE sees passengers only while the train is running, also through the API.** This is not a new rule. The page did it already, but the server did not check it.

### Online database, Redis and backups: BR-31, BR-47 (Sakib, 2026-12-17, P9 part 3)

| Question | Choice | Reason |
|---|---|---|
| Where is the limit of each user counted? | **In the memory of the server.** Alternative: in Redis. | One request would cost 5 Redis commands, and the free plan has 500,000 in a month. |
| Redis for the website? | **The same free database as the PC, with other names in it.** Alternative: a second account. | The free plan has one database. |
| Backups? | **Every day on the PC of Sakib, in `E:\eTrainTicket\backups`, the newest 14 stay.** Alternative: on GitHub; but the project is public there. | One backup has about 0.3 MB. Sakib has 1 GB for a year, and we need about 70 MB. |

### The live website: BR-47, BR-48 (Sakib, 2026-12-17, P9 part 4)

| Question | Choice | Reason |
|---|---|---|
| Who changes the online tables? | **GitHub, before each deployment.** The address of the owner is a secret that only `main` can use. Alternative: Sakib runs a command before each merge. | Nobody can forget it, and the server never knows this address. |
| SSLCommerz does not answer online? | **Go live with shurjoPay.** R10.1 and R10.4 stay open. Alternative: wait with the website. | The sandbox of SSLCommerz was often down. |
| Search engines? | **They do not show the website.** Alternative: they show it. | Nobody should think that it is the real railway. |
| Address? | **`etrain-demo.vercel.app`**, with a number if it is taken. | The name says that it is a demo. |

### Final review: BR-34, BR-49 (Sakib, 2026-12-17, P9 part 5)

| Question | Choice | Reason |
|---|---|---|
| SSLCommerz (R10.1, R10.4)? | **One more try on the live website. Without an answer, it becomes a known limitation.** Alternatives: no more try; or wait until it works. | shurjoPay works, and the sandbox of SSLCommerz is not in our hands. |
| What does Graphify read? | **Only the code, without AI.** Alternative: also the documents. | Nothing leaves the PC, and it costs nothing. |
| Where is the graph? | **`docs/graph/` in the public project.** Alternative: only on the PC. | Everybody can see it. |
| Demo accounts in the README (R29.4)? | **No shared password.** The README shows how to register with invented data, and how to get the staff roles on the own PC. Alternatives: one public passenger account; or public staff accounts. | Anybody could change the password of a shared account, and a stranger with a staff role could cancel trains. **This replaces** "demo credentials" in R29.4. |
| Where does the last full test run? | **On GitHub, with the pull request.** Alternative: also on the PC. | It is a clean computer with a real Redis, and the PC is slow. |

## 5. Notes for other documents

- **CLAUDE.md section 10** was updated on 2026-12-11 (Sakib asked): it now says 4 tickets per user per purchase day across all trains, shared with counter tickets by NID, and points to this file.
- CLAUDE.md section 10's other defaults are consistent with this file: quota cutoff 65% (BR-19), fare formula + BDT 20 service charge (BR-24), offDay meaning, simulated train arrival, seat colours (BR-44).
