# P2 subtask 4, part 3: Logout in all tabs, and the account pages

Branch: `feature/user-authentication`. Requirements: R1.6, R1.7, R21.1, R21.2. Rules: BR-01, BR-04, BR-05, BR-36.

There is no beginner version this time. The pages use the same form pieces as the login pages, so both versions would be almost the same.

## 1. The idea

**Logout.** You log out in one tab. Before this task, another open tab could still work for up to 15 minutes. Now two things happen:

1. **The server refuses the old access token at once.** This is the real protection.
2. **The other tabs hear about it** and show the login page by themselves. This is for comfort.

Big websites usually do both too.

**Pages.** A user can now change the name, email, phone and password, and read the simulated SMS. The admin can give roles.

## 2. New words

| Word | Meaning |
|---|---|
| Session id | A random number for one login on one device. All tokens of this login contain it. |
| `BroadcastChannel` | A free tool in the browser. Tabs of the same website can send each other messages. |
| Two-step change | First the new value and the password, then the code. The old value counts until the code is right. |
| `key` (React) | A name for a component. With a new key, React throws the old one away and starts fresh. |

## 3. Files

| File | What it does |
|---|---|
| `backend/prisma/migrations/20261214184631_add_session_id/` | The column `RefreshToken.sessionId` |
| `backend/src/lib/tokens.js` | The access token contains the session id (`sid`) |
| `backend/src/repositories/user.repository.js` | `findTokenOwner` finds the user only while the login is open |
| `backend/src/services/auth.service.js` | `login`, `refresh`, `logout` keep or end the session |
| `frontend/src/api/otherTabs.js` | The messages between the tabs |
| `frontend/src/context/AuthContext.jsx` | Sends and hears these messages |
| `frontend/src/features/profile/` | The profile page. `ChangeWithCode` is used for email and phone |
| `frontend/src/features/sms/SmsPage.jsx` | The simulated SMS |
| `frontend/src/features/admin/` | The admin page |
| `frontend/src/components/SubmitForm.jsx` | Fields, button, error and success text of every form |
| `frontend/src/routes/rolePages.js` | Which role has which page |
| `e2e/helpers.js`, `e2e/tests/` | Browser tests for two tabs, the profile and the admin |

No new packages.

## 4. The logout, step by step

1. Rahim logs in on the phone. The server makes a session id, for example `a1`, and writes it into the `RefreshToken` row and into the access token.
2. Every refresh makes a new row, but keeps `a1`. A login on the laptop gets another one, `b2`.
3. Rahim presses "Log out" in the first tab. The server deletes **all rows with `a1`**.
4. The first tab sends the message `logout`. The second tab forgets its token and shows the login page.
5. Someone copied the access token of the phone before. They send it now. `findTokenOwner` looks for the user **and** an open row with `a1`. It finds nothing, so the answer is 401.
6. The laptop still has `b2` and stays logged in.

**The price:** nothing new for each request. We already read the user. Now the same query also looks for the session.

**BR-04 does not change:** 15 minutes, 7 days and the httpOnly cookie are the same.

## 5. The important parts

### A refresh and a logout at the same moment

A second tab may refresh in the same moment as the logout. Its new row could appear just after the delete, and the login would be back. So `refresh` and `logout` both call `lockSession` first. It locks all rows of this login (`SELECT ... FOR UPDATE`), and the other one must wait until the first is finished. If the refresh was first, the logout then also deletes the new row.

**This was a bug in the first version (fixed on 2026-12-15).** There, the logout only waited when it had to change the old row. But a token that another tab used in the last 10 seconds is already changed, so the logout did not wait, and one tab could stay logged in. It happened about once in 150 tries. So the same test passed after the push and probably failed in the pull request. A test that fails only sometimes is often a real bug, so never just run it again.

The other order is also possible: the logout is faster, and the refresh finds no row. Before, this looked like a stolen token, and **all** devices were logged out. Now the server checks first if the row still exists.

### A token without a session id

`readAccessToken` refuses it. This matters, because Prisma ignores a condition that is `undefined`. Without the check, the question "is this login open?" would become "does this user have any login?".

### The message is not the protection

Anyone can change the JavaScript in their own browser, and a very old browser has no `BroadcastChannel`. Then the tab stays open, but its next request gets a 401 and it shows the login page.

### The profile page

- **Email and phone** use the same component, `ChangeWithCode`. Only the texts and the two API functions are different.
- **The password form** gets a new login from the server, saves the new token and empties its fields.
- **A wrong current password is a 400, not a 401.** A 401 would start a refresh and could end the login.

### The admin page

The list of roles has no "Admin", because there is only one admin. The backend and the database refuse it too. `key={user.id}` gives every found user a fresh form. Otherwise "The role is saved." of the last user would still be there.

## 6. Tests

- **`auth.test.js`:** an access token is dead right after the logout, in all tabs, and the laptop still works. Another test sends a logout and three refreshes together, ten times.
- **`otherTabs.test.jsx`:** the simulated browser has no `BroadcastChannel`, so the test brings a small fake one and plays the other tab.
- **`tabs.spec.js`** (Playwright) uses two real tabs of one real browser. Nobody reloads the second tab.
- **`profile.spec.js`:** a user changes everything and then logs in with the new phone and the new password. In a second test the admin makes a user a TTE, and the user sees the TTE page.

The browser tests now use the **built** website (`vite build`). Vite allows only one development server in a folder, and that one may be yours.

## 7. Results

| Check | Result |
|---|---|
| `npm test` in `backend/` | 414 passed, 8 skipped (they need a real Redis). One more test was added after this run; its file passed with 52 tests |
| `npm run test:redis` | 16 passed on Upstash |
| `npm test` in `frontend/` | 76 passed |
| `npm test` in `e2e/` | 7 passed, also in a clean copy without `.env` |
| 11 bugs planted on purpose | First 9 caught. I improved two tests, and then the last 2 were caught too |

The two missed bugs were useful. One showed that no test looked for a wrong "saved" text next to an error. The other one was the race between logout and refresh: ten random tries did not hit the right moment. The new test locks the user row, so the refresh stops in the middle and the test hits the moment every time.

## 8. What is not finished

- **The SMS page** does not update by itself. Live updates come with Socket.IO in a later phase.
- **A changed name** appears in another open tab only after a reload.
- **The purchase history** (R21.3, R21.4) needs tickets, so it comes later.

## 9. Try it yourself

1. Restart the backend, because the database has a new column.
2. Log in, open `/profile` in a second tab, and log out in the first one. Watch the second tab.
3. Log in again and change your phone number. Open "SMS messages" for the code.
4. Log in as the admin, open "User roles" and make your user a TTE. Reload the page of the user.

## Questions for you

1. Why is the message between the tabs not enough for a safe logout?
2. Why does the laptop stay logged in when the phone logs out?
3. Why does the old email address count until the code is right?
