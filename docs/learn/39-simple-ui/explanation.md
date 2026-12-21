# Task 39: a simpler and better organized website

Asked by Sakib on 2026-12-17. No new features, no new packages, no changes to the backend. The design guides are Unslop and Impeccable (only their texts, in `.claude/skills`).

## Step 1: the menu, the shared button and card, the home page

### 1. What changed

| Before | Now |
|---|---|
| "Backend: online" on the home page | Gone. While a sleeping server wakes up, the page says "Loading..." |
| All links in one row, 4 lines on a phone for an admin | A short row. Profile, Emails, SMS and Log out are under the name. A phone has the button "Menu" |
| The green button written again in many files | One `Button.jsx`. The older pages follow in steps 2 to 5 |
| Guest page: only text and links | Two cards: book a seat, or only look at the times |

### 2. New idea: disclosure

A **disclosure** is a button that shows and hides a part of the page. `aria-expanded="true"` or `"false"` tells a screen reader if the part is open. We have two: "Menu" on a phone, and the name of the user on a wide screen.

`lg:` in Tailwind means "only when the window is at least 1024 pixels wide". So `hidden lg:flex` = hidden on a phone, in a row on a computer. This is **mobile-first**: the classes without a prefix are for the phone.

### 3. `hooks/useDisclosure.js`, line by line

| Lines | What | Why |
|---|---|---|
| 16 | `key` of the location | React Router gives every visit of a page its own key |
| 17 | `isOpen` | open or closed |
| 19-20 | two refs | a ref is a hand on a real element of the page: the area, and its button |
| 24-27 | new key: close | A click on a link changes the page, but the header stays. Without this, the menu would stay open over the new page |
| 30-32 | closed: do nothing | no listeners while nobody needs them |
| 34-40 | Escape closes | and the focus goes back to the button, because the focused link has disappeared |
| 41-45 | outside? Then close | `contains` asks: is the clicked element inside of the area? |
| 47-49 | three listeners | a key, a click or touch, and the Tab key that leaves the menu (`focusin`) |
| 50-54 | clean up | React calls this when the menu closes. Without it, every opening would leave three more listeners |

**Example:** you click your name. `toggle` sets `isOpen` to true, `aria-expanded` becomes "true", and the effect adds the listeners. You click "Emails": the page changes, the key is new, `isOpen` becomes false, and the effect removes the listeners.

**Who uses it:** `Header.jsx` line 16 and `UserMenu.jsx` line 11.

### 4. The other files

- **`components/Header.jsx`**: the green bar. Lines 19-29 log out. Line 60: the error is outside of the `<nav>`, because the menu is already closed when the error comes.
- **`components/UserMenu.jsx`**: the part that depends on the user. Line 79 adds the pages of the role. Line 85: "Verify email" is not hidden under the name, because nobody can book without it.
- **`components/HeaderLink.jsx`**: `NavLink` is a `Link` that knows if its page is open. Line 12, `end`: only the exact address counts.
- **`components/Button.jsx`**: three looks (lines 4-8). With `to` it is a link (line 26). Line 30: `type="button"`, because a button in a form sends the form without it.
- **`components/Card.jsx`**: the white box. `as` chooses the HTML element, for example `section`.
- **`index.css`**: **design tokens** (lines 7-13). `bg-brand` says what a colour is for. Another main colour is now one change. Lines 26-34: a clear line shows where the keyboard is.
- **`features/home/HomePage.jsx`**: lines 65-69 show "Loading...".

**Deleted:** `BackendStatus.jsx`, `useBackendHealth.js`, `health.api.js` and their two test files. Nothing else used them. The address `/api/health` of the backend stays, because Render asks it.

### 5. Beginner and final version

Open `beginner/UserMenu.beginner.jsx` and `components/UserMenu.jsx`. In VS Code: right click on the first, "Select for Compare", then right click on the second, "Compare with Selected".

| | Beginner | Final | Problem that it solves |
|---|---|---|---|
| Open and close | `useState` in two files (`Layout` 14, `UserMenu` 15) | one hook, `useDisclosure` | the same rules two times |
| New page | stays open | closes (hook, 24-27) | the menu covers the page |
| Escape, click outside, Tab | nothing | closes (hook, 34-49) | people expect it, and the keyboard needs it |
| Error of the logout | inside of the menu (85) | outside (`Header`, 60) | on a phone, nobody would see it |
| Look of a link | `py-2` ten times | `HeaderLink` | one change instead of ten |
| Current page | not shown | darker, `aria-current` | people see where they are |

`Button`, `Card` and the colours have one version only. A beginner version would be the same.

**Alternative:** a ready menu from a library such as Radix. It also does this, but it is one more package, and we need only about 60 lines.

### 6. Tests

Jest knows no CSS, so a closed menu is not hidden there. The unit tests read `aria-expanded`. A real browser checks what people see.

| File | What it would catch |
|---|---|
| `UserMenu.test.jsx` | a menu that stays open after Escape, a click outside, Tab or a new page |
| `Button.test.jsx` | a normal button that sends a form |
| `HomePage.test.jsx` | the old status comes back, or an empty page while the server sleeps |
| `e2e/tests/home.spec.js` | the phone menu does not open, is too wide, or loses the focus |

The other browser tests had to learn the new menu. `clickInHeader` in `e2e/helpers.js` opens the menu first when the link is hidden. They still check the same things.

## Step 2: search, train cards, train information

| Before | Now |
|---|---|
| Four fields below each other, also on a wide screen | One white card: 1 field in a row on a phone, 2 on a tablet, 4 on a computer |
| Times as small as every other text | Times are big, "(+1 day)" is small (`ClockTime.jsx`) |
| Price and free seats look the same | The price is big and bold. Free seats are green, "No seats" is grey |
| A train card uses only the left half | On a computer: the train on the left, its classes on the right |
| "Change search" was a link, the days were small buttons | Three buttons of one kind in one row |

**New idea: visual hierarchy.** People do not read a page, they look for something. Here it is the time and the price. So these are big, and the other words are normal or grey.

- **`features/search/TripCard.jsx`**: `ClassOption` is one class with its price (lines 28-54). Lines 72-76 collect the tags. `filter(Boolean)` throws away every `false`. Line 81: from `lg` on, 15rem for the train, and the rest for the classes. Line 94: a line on the screen says nothing to a screen reader, so it hears "to".
- **`features/search/SearchForm.jsx`** line 101: the `grid` with 1, 2 or 4 columns.
- **`components/ClockTime.jsx`**: `formatTime` gives "05:10 (+1 day)". Lines 18-19 cut it after 5 letters.
- **Small shared parts:** `Tag.jsx` (yellow word), `TextLink.jsx` (a link high enough for a finger), `FormCard.jsx` (a card that starts with a field).
- **Prices** above 999 now have a comma, "৳1,513", as on all other pages. They use the same `formatFare`.

## Step 3: seats, hold and payment

The seats, the coach buttons and the four colours are the same as before. The change is the place of the next step.

| | Phone | Computer |
|---|---|---|
| Before | a bar at the bottom | the same wide bar at the bottom, over the seats |
| Now | a bar at the bottom | a card beside the seats. It stays visible while you scroll |

### Beginner and final version

Open `beginner/ContinueBar.beginner.jsx` and `features/booking/ContinueBar.jsx`.

| | Beginner | Final | Problem that it solves |
|---|---|---|---|
| Two places | the same box two times (lines 19 and 42), one is always hidden | one box, `StickyBar` | a change in one box is easily forgotten in the other |
| Place on a computer | `fixed ... right-8` | a column of a grid (`SideLayout`) | on some window sizes, a `fixed` box covers the seats |
| Tests | 9 of 26 failed: "Found multiple elements" | 26 of 26 passed | there is only one "Continue" button |

I ran the beginner version with the tests of `SeatPage`. The 9 failures are real. They say: there are two buttons with the same name on this page.

### `components/SideLayout.jsx`, line by line

| Lines | What | Why |
|---|---|---|
| 16 | `lg:grid` with two columns | `minmax(0,1fr)` = the rest of the width, `20rem` = the smaller part |
| 17 | `children` | the main part: class, coach, seats |
| 18 | `contents lg:block` | on a phone, this box does not count (see below). On a computer, it is as high as the seats |
| 19 | `lg:sticky lg:top-0` | the card moves with you, inside of the box of line 18 |

**New idea: `position: sticky`.** An element scrolls like all others, but it stops at the edge of the window, and stays there. It can never leave its parent.

**New idea: `display: contents`.** The box itself disappears, and only its children stay. On a phone, the bar must stay at the bottom while you look at the seats. Its parent must then be the area **with** the seats. With `contents`, lines 18 and 19 do not count, so the parent is line 16.

**Who uses it:** `SeatPage.jsx` line 235, `StandingPage.jsx` line 126, `HoldPanel.jsx` line 161.

- **`SeatPage.jsx`** lines 210-230: `nextStep` is the price and the button, or the form for the customer at the counter.
- **`components/Notice.jsx`**: one coloured box for "seats are held", "refund", "are you sure?". `tone` chooses the colour.
- **`index.css`** line 18, `scroll-padding-bottom`: with the Tab key, the browser scrolls to the next seat. Now it stops above the bar, and not behind it.
- **"Release seats"** was red. Now it is a normal button, because you can choose seats again. Red is only for things that nobody can undo.
- **The test payment page** keeps its own look. It plays the website of another company.

## Step 4: my account

| Page | Change |
|---|---|
| My bookings | The status is at the top right. "View ticket" is a button. All links of one booking are in one row |
| Log in, register, verify email, feedback, verify ticket | The form is in a card (`FormPage.jsx`, `FormCard.jsx`) |
| Ticket, cancel, upgrade, profile, emails, SMS | The same card, button and coloured box as everywhere |

`BookingRow.jsx`: `hasActions` asks if there is any link. Without it, a cancelled booking would have an empty row at the end.

## Step 5: staff pages

User roles, trips, feedback, XTRA coaches, holiday trains, counter and TTE have the same card and buttons now. `tte/look.js` is deleted: it had only the look of a card, and `Card` does this now.

Steps 4 and 5 and the small parts have one version only. A beginner version would be almost the same.

## Tests for steps 2 to 5

No unit test was changed for steps 2 to 5. They look for names and roles, for example "the button Continue", and not for colours or places. So they can say if the new pages still do the same.

One browser test is longer: `e2e/tests/search.spec.js`, "every seat has its place". It now also measures that "Continue" is to the right of the seats on a computer, and visible without scrolling on a phone. Jest cannot do this, because it knows no CSS.

**Checked by a script in a real browser, on 38 pictures of pages in two sizes (1280 and 375 pixels), with invented answers of the backend:** nothing is wider than the window, every text has a contrast of at least 4.5 to 1 with its background, and every button or link in a row of its own is at least 24 pixels high.

**Contrast** is how different two colours are. 1 to 1 is white on white. 4.5 to 1 is the limit of the WCAG rules for normal text.

## Final check before the pull request (2026-12-21)

| Problem | Reason | Fix |
|---|---|---|
| The TTE browser test failed when all tests ran together | Another test adds an XTRA coach to the same train. The test helper sometimes took that coach | `backend/tests/helpers/e2eServer.js`: only coaches without a plan (`planId: null`), and a fixed order |
| 8 website tests failed from one day to the next | They use 20 December 2026 as a day in the future. On 21 December, it is over | The clock of these 3 test files stands still on 14 December 2026 |
| One TTE unit test failed once | Not proven. The PC was very busy, and a test waited only 1 second for a page | `frontend/tests/setup.js`: up to 5 seconds. A page that never comes still fails |
| 18 medium warnings of `npm audit` | Old versions of `glob` and `minimatch`, used only by Jest | `overrides` in both `package.json` files |

**New idea: time bomb.** A test that is green today and red later, although nobody changed the code. The reason is nearly always a fixed date together with the real clock. To find the others, I ran all website tests once with a clock that was 300 days later. All passed.

**New idea: `overrides`.** Jest chooses its own packages. `overrides` in `package.json` tells npm: use this version, also inside of other packages. When a newer Jest uses safe versions by itself, delete these two lines.

**`getSaleDays()`** in `ExtraCoachesPage.jsx` and `HolidayTrainForm.jsx`: it gives the same "today" as before, but the tests can stop its clock, as on the search page.
