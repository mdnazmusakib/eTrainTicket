# P3 subtask 2: The search and train pages

Branch: `feature/search-and-fares`. Requirements: R2.5 to R2.8, R6.3, R18, R20. Rules: BR-12, BR-17, BR-35.

## 1. The idea

| Address | What people see |
|---|---|
| `/` | The search form, and the last 5 searches |
| `/search?from=CGP&to=DAC&date=2026-12-20&class=SNIGDHA` | All trains of this day |
| `/trains` | All trains, with a field to find one |
| `/trains/741` | Timetable and route of one train |

## 2. New words

| Word | Meaning |
|---|---|
| Query string | The part of a URL after `?`. Here it holds the whole search |
| Race condition | Two answers arrive in the wrong order, and the wrong one wins |
| `datalist` | A list of suggestions for a text field. The browser can do this alone |
| `localStorage` | A small store in the browser. It stays after the browser is closed |
| Derived value | A value that we calculate from other values, instead of saving it |

## 3. Files

| File | What it does |
|---|---|
| `features/search/SearchForm.jsx` | From, To, date, class |
| `features/search/ClassField.jsx` | The class dropdown |
| `features/search/SearchPage.jsx`, `TripCard.jsx` | The results; one train |
| `features/search/RecentSearches.jsx`, `savedSearches.js` | The last 5 searches |
| `features/trains/TrainListPage.jsx`, `TrainPage.jsx` | The train pages |
| `hooks/useApi.js` | Loads data for all these pages |
| `lib/dates.js` | Days and times of Bangladesh |
| `backend/.../recentSearch.*.js` | The searches of logged-in users: route, controller, service, repository |
| `backend/prisma/migrations/..._add_recent_searches/` | The new table |

No new packages.

## 4. The form

**The class dropdown opens only when From, To and the date are right.** It loads the trains of this route and day, and lists only their classes.

There is no extra address in the backend for this. `GET /api/trips` already sends the classes of every train, so a second address would do the same work again.

`isReady`, `from` and `to` in `SearchForm` are derived values. They are calculated from the text on every change. So they can never be old.

People can type in English, in Bangla, or the station code.

## 5. The results page

### Why the search is in the URL

A reload keeps the search, the back button works, and people can send the link to a friend. But people can also change the URL, so the page checks every part. If something is wrong, it shows the form.

### Why `useApi` throws away old answers

1. You open 20 December. The answer is slow.
2. You click "Next day". The answer for the 21st comes at once.
3. Now the answer for the 20th arrives.

The beginner version would show the trains of the 20th under the date of the 21st. `useApi` stops the old request, and it saves each answer together with its path. An answer for another path is never shown.

### The two tags

- **No seats available:** every class has 0 free seats.
- **This class is not on this train:** the chosen class is missing. The other classes are shown with their fares.

Colours alone are not enough, because some people cannot see the difference. So the chosen class also has the text "Your class".

## 6. The last 5 searches

| | Guest | Logged-in user |
|---|---|---|
| Where | `localStorage` of this browser | Table `RecentSearch` |
| On another device | No | Yes |

A guest list is never copied into an account. On a shared PC, that would give you the searches of another person.

The table has a unique rule for user, from and to. So the same route is saved only once, with the newest date. Saving and deleting old rows happen in one transaction.

When the day of an old search is over, the link opens today.

## 7. Beginner and final version of the results page

| | Beginner | Final |
|---|---|---|
| Two answers in the wrong order | Can show the wrong day | Old answers are ignored |
| Error from the backend | "Loading..." for ever | Shows the message |
| Old or wrong link | Empty page (crash) | Shows the form |
| Time | The clock of this PC | Always Bangladesh time |
| Previous / next day | Never stops | Stops at today and at the last day |
| Structure | One component with about 90 lines | Small components, one hook |

12 of the first 16 tests failed with the beginner version. Each one showed a real weakness.

## 8. Tests

- **`SearchForm.test.jsx`, `SearchPage.test.jsx`, `trains.test.jsx`** open the whole app with a fake backend. The clock stands still at 14 December 2026.
- **`recentSearch.test.js`** uses the real test database.
- **`search.spec.js`** uses a real browser, the real backend and five real trains.

### What the planted bugs taught us

In the first round, 1 of 3 planted bugs was not found: the late answer of another day. The test checked the page before React had drawn it again. With `act(...)`, the test now waits for that. In the second round, all 13 planted bugs were caught.

### A trap on Windows

`RecentSearches.jsx` and `recentSearches.js` were in one folder. Windows sees no difference between big and small letters, so the import loaded the wrong file. On GitHub (Linux) it would have worked. Now the second file is `savedSearches.js`.

## 9. Results

| Check | Result |
|---|---|
| All page tests (`npm test` in `frontend/`) | 112 passed |
| All browser tests (`npm test` in `e2e/`) | 9 passed |
| The backend tests of the search and the last searches | 43 passed |
| ESLint and Prettier | No problems |
| Planted bugs, second round | All 13 caught |

The full backend run is done by GitHub in the pull request, because it is slow on a small PC.

## 10. What is not finished

- People cannot choose a seat yet. That is P4.
- Bookings do not exist yet, so the free seats do not go down.
- `npm run db:trips` must still be started by hand.

## Questions for you

1. Why is the search in the URL, and not only in the memory of the page?
2. What can happen when an old answer arrives late?
3. Why is the guest list not copied into the account?
