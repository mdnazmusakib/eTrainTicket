# P2 subtask 4, part 2: Database rules and login pages

Branch: `feature/user-authentication`. Requirements: R1.1 to R1.5, R1.7, R16.6. Rules: BR-01, BR-03, BR-04, BR-05.

## 1. The idea

Two things were built:

1. **The database says no.** Until now only our code checked a phone number. Now the table `User` checks it too. If our code has a bug one day, wrong data still cannot get in.
2. **The first real pages.** A visitor can register, type the code from the email, log out and log in again. The header shows who is logged in.

## 2. New words

| Word | Meaning |
|---|---|
| CHECK constraint | A rule in the database. A row that breaks it is refused. |
| Partial index | An index that contains only some rows, for example only the admins. |
| Context (React) | A value that every component can read, without passing it through all the others. |
| Guard route | A route that first asks "may this person see this page?". |
| Single flight | Several callers ask for the same thing at the same time, and share one request. |
| Grace period | A short extra time after the end. Here: 10 seconds. |

## 3. Files

| File | What it does |
|---|---|
| `backend/prisma/migrations/20261214180354_add_user_rules/migration.sql` | Five CHECK rules and "only one admin" |
| `backend/src/services/auth.service.js` (122-161, 180-187) | The 10-second rule; the logout deletes the token |
| `frontend/src/api/apiClient.js` | Sends JSON and the token, reads the error of the backend |
| `frontend/src/api/session.js` | Keeps the access token in memory and refreshes it |
| `frontend/src/api/auth.api.js` | One function for each login endpoint |
| `frontend/src/context/AuthContext.jsx` | Tells the whole app who is logged in |
| `frontend/src/routes/guards.jsx` | `ProtectedRoute`, `GuestRoute`, `RoleRoute` |
| `frontend/src/hooks/useSubmit.js` | The same steps for every form |
| `frontend/src/components/` | `TextField`, `FormPage`, `UserMenu` |
| `frontend/src/features/auth/`, `features/staff/` | The pages |
| `backend/tests/helpers/e2eServer.js` | The server for the browser tests, with a fake mailbox |
| `e2e/tests/account.spec.js` | The way of a new user in a real browser |

No new packages.

## 4. The database rules

```sql
ADD CONSTRAINT "User_phone_check"
  CHECK ("phone" ~ '^01[3-9][0-9]{8}$')
```

`~` means "fits this pattern". PostgreSQL checks it on every insert and update.

```sql
CREATE UNIQUE INDEX "User_one_admin_key" ON "User" ("role") WHERE "role" = 'ADMIN';
```

A normal unique index on `role` would allow only one TTE as well. `WHERE` puts only admins into the index. So the word `ADMIN` can be there once, and the other roles are free.

**Why by hand?** Prisma cannot write CHECK rules. I created an empty migration with `--create-only` and typed the SQL. Then I checked that Prisma does not want to remove it with the next migration.

**Why both, Zod and the database?** Zod gives a friendly message for each field. The database gives only an error, but nobody can walk around it.

## 5. One login, step by step

1. Rahim opens `/tte` without a login. `ProtectedRoute` sees `guest` and opens `/login`. It remembers `/tte` in `state.from`.
2. He types phone and password. `useSubmit` (24) stops the normal browser reload, switches the button off and calls `login`.
3. The backend answers with an access token and the user, and sets the refresh cookie. `saveSession` keeps the token in a variable.
4. `AuthContext` gets the user, so React draws everything again that uses it. `GuestRoute` (29) sees a logged-in user and opens `/tte`.
5. `RoleRoute` (49) compares the role. A TTE sees the page. Rahim is a normal user and sees "No access".

**After a reload** the variable is empty. `AuthProvider` asks `/auth/refresh`, and the browser adds the cookie. Until the answer is there, the status is `loading`. Without this third status, a logged-in user would see the login page for a moment after each reload.

## 6. The important parts

### Keeping the login alive (`session.js`)

The access token works 15 minutes. After that the backend answers 401. `authorizedRequest` (68) then gets a new token and sends the request again, **once**.

`runningRefresh ??= ...` (51) means: start a refresh only if none is running. Three requests that fail together share one refresh.

### The 10-second rule (backend, 140-147)

Each refresh token works once. If an old one comes back, the backend thinks of a thief and ends all logins. But two open tabs, or a lost answer on a bad connection, look the same. So the old token still works for 10 seconds.

**The price:** a thief who uses a stolen cookie within these 10 seconds is not noticed. That needs very good timing, and the cookie cannot be read by scripts. It is the usual trade-off.

**The logout changed too.** It deletes the token now. Before, it only marked it as replaced. With the 10-second rule, a login could have come back after the logout.

### The guards are not security

Everybody can change JavaScript in their own browser. The guards only make the pages comfortable. The real check is in the backend, on every request.

### Why the token is never in `localStorage`

If someone ever gets a script into our page, it can read `localStorage` and send the token away. It cannot read a variable inside a module so easily, and it cannot read an `httpOnly` cookie at all.

## 7. Beginner vs industrial

Snapshot: `beginner/session.beginner.js`. It passed 5 of 9 tests.

| Part | Beginner | Industrial | Why |
|---|---|---|---|
| Three requests with an old token | Three refreshes | One shared refresh | Less work, and no false alarm |
| A 500 from the server | Refreshes and tries again | Refreshes only after a 401 | A new token does not repair the server |
| No network during a refresh | Logs the user out | Keeps the login | A tunnel is not a logout |
| Logout during a refresh | The refresh brings the login back | Waits for it, then forgets | Logged out means logged out |

The pages have one version only. A beginner and an industrial login form would be almost the same.

## 8. Tests

- **`userRules.test.js`** (Jest, test database) writes wrong rows directly, without our checks. It looks for the name of the rule in the error, so the test fails if another rule refused the row.
- **`session.test.js`** and **`auth.test.jsx`** (React Testing Library) open the whole app with a fake `fetch` (`tests/fakeBackend.js`). They search for things like a user does: by label, button and heading.
- **`account.spec.js`** (Playwright) uses a real browser, the real backend and the test database. The code comes from a fake mailbox. The tests use the ports 3100 and 5174, so they never touch your own servers or the development database.

One old test was changed, because the rule changed: five refreshes together now all work. Before, four of them were treated as a thief.

## 9. Results

| Check | Result |
|---|---|
| Database rules, before the migration | 14 of 17 tests failed, as expected |
| `npm test` in `backend/` | 411 passed, 8 skipped (they need a real Redis) |
| `npm run test:redis` | 16 passed on Upstash |
| `npm test` in `frontend/` | 44 passed |
| `npm test` in `e2e/` | 3 passed, also in a clean copy without `.env` |
| 9 bugs planted on purpose | 8 caught |

The ninth bug removed the `loading` check in `ProtectedRoute`. A user sees no difference: `GuestRoute` waits too, and then goes back to the same page.

## 10. What is not finished

- **Part 3:** the pages for the profile, the password, the simulated SMS and the admin.
- **Two tabs:** after a logout in one tab, another open tab can still work until its token ends (at most 15 minutes) or the page is reloaded.
- **The code page always says "We sent a code"**, also when the mail server did not answer during the registration. "Send a new code" then shows the real error.

## 11. Try it yourself

1. Start the backend and the frontend, open <http://localhost:5173> and register. The code is in your Ethereal mailbox.
2. Open `/counter`. You see "No access".
3. Press F12, open "Application", then "Cookies". The cookie `refreshToken` has a tick at `HttpOnly`. Now type `document.cookie` in the console: the cookie is not there.

## Questions for you

1. Why does `AuthContext` need `loading`, and not only `guest` and `loggedIn`?
2. Why is `RoleRoute` not enough to protect the counter portal?
3. Why can the index "only one admin" not be a normal unique index?
