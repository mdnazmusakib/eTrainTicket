# Fixes from the test report of P0 to P4

Branch: `fix/qa-p0-p4-findings`. Findings: 2, 3, 4, 6, 7 and 8 of `docs/qa/P0-P4-test-report.md`. Requirements: R13, R15.2, R26, BR-32.

There is no beginner version this time. Each fix is a few lines, and both versions would be almost the same (CLAUDE.md section 4).

## 1. What is different now

| # | Before | Now | Where |
|---|---|---|---|
| 2 | "My bookings" showed an old status | It loads again when you come back to the tab, and when the first hold ends | `MyBookingsPage.jsx:39-53`, `useReturn.js` |
| 2 | Without internet at 0:00, the booking page showed no text | It shows the error and "Try again" | `BookingPage.jsx:147-149`, `LoadState.jsx:13-26` |
| 3 | Every page had the same tab title, and the focus stayed on the old link | Own title, and the focus moves to the heading | `PageHeading.jsx` |
| 4 | "Some fields are not correct." and no way on | A clear page with a link to the search | `BrokenLink.jsx`, `BookingPage.jsx:111-121`, `SeatPage.jsx:84-91` and `291-295` |
| 6 | One user could open any number of live connections | At most 10 | `seatUpdates.js:36-46`, `liveSeats.js:70-74` |
| 6 | No limit for new access tokens | 30 per minute for one IP address | `auth.routes.js:43` |
| 7 | An unknown API address answered with HTML | 404 in JSON | `app.js:71-76` |
| 7 | The browser was allowed to keep private answers | `Cache-Control: no-store` | `auth.js:15-17`, `sessionCookie.js:28-29` |
| 8 | "Back to the trains" was 24 px high | 44 px | `SeatPage.jsx:184` |

## 2. New ideas

### Focus after a page change

In a normal website, a click loads a new page, and a screen reader reads its title. In React, only a part of the page changes, and the screen reader says nothing. So `PageHeading` does two things:

1. It sets `document.title`, the text in the browser tab.
2. It moves the focus to the new `h1`. The screen reader then reads it.

`tabIndex={-1}` means: the code may set the focus here, but the Tab key does not stop here.

**When it does not move the focus:**

- When the website has just opened. The browser does the work then.
- When you are still on the same page and your button is still there.

**Example:** you click "Verify". The form and its button disappear, so the focus is nowhere. The new heading "Your email is verified" takes it.

### Check and act without a pause

The limit of 10 connections has two steps: "are there already 10?" and "add this one". When something else can run between them, 12 tabs can all see "9" and all get in. In JavaScript, nothing runs between two lines without an `await`. So there is no `await` between them.

```
check the login (await)  ->  count the room  ->  join the room  ->  go on
                             \___ no await here ___/
```

Socket.IO takes a closed connection out of the room by itself. So we do not need an own counter, which could become wrong.

### After a refusal, wait longer

When the server says "too many", the page tries again after 30 seconds, and does not ask for a new token. With the old 2 seconds, one extra tab would use all 30 tokens per minute, and other tabs could look logged out.

### `no-store`

On a shared PC, the next person could press the back button and see your bookings from the memory of the browser. `no-store` forbids to keep the answer. The header is set in the login check (`auth.js`), so a new private route cannot forget it. Public answers, like the list of stations, may still be kept.

### Coming back to the tab

| Event | When it comes |
|---|---|
| `visibilitychange` | You change to this tab |
| `focus` | You click into this window, also when two windows are side by side |
| `online` | The internet is back |

Two of them can come together. `useApi` then cancels the first request.

## 3. Tests

| File | What it checks |
|---|---|
| `backend/tests/api/answers.test.js` (new) | 404 in JSON, `no-store` on private answers, not on public ones |
| `backend/tests/api/rateLimit.test.js` | Request 31 for a token gets 429, and one minute later it works again |
| `backend/tests/api/seatUpdates.test.js` | 12 connections at the same moment: exactly 10 get in. After one closes, a new one gets in |
| `frontend/src/components/PageHeading.test.jsx` (new) | Titles, and when the focus moves and when not |
| `BookingPage.test.jsx`, `SeatPage.test.jsx`, `liveSeats.test.js` | The new list, broken links, no internet, waiting 30 seconds |
| `e2e/tests/home.spec.js` | Title and focus in a real browser |

**Planted bugs:** I put 11 bugs into a copy of the code, one at a time. Two got through at first. One showed a missing test. The other showed a weak test: it looked for the text "Step 2" in the element with the focus. When the focus was lost, that element was the whole page, and the whole page also has this text. Now all 11 are caught.

## 4. What to know

- The limit of 10 connections counts on one server. With two servers, it would be 10 on each (see O-6 in `docs/ARCHITECTURE.md`).
- The limit of 30 tokens counts for one IP address. Every page load needs one token. In a very large network with one address, for example a university, a page load over the limit looks like a logout until the next reload. We check this number in P9.
