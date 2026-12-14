# P2 subtask 1: Accounts and login (backend)

**Date:** 2026-12-14 · **Branch:** `feature/user-authentication` · **Requirements:** R1.1, R1.2, R1.4, R1.5 and the API part of R1.7 (BR-03, BR-04, BR-05); all "In Progress"

**Two versions:** the beginner version is one file, [beginner/auth.beginner.js](beginner/auth.beginner.js). It has known security bugs, so use it only for reading. The industrial version is split into layers.

## 1. The idea with a small example

Think of a hotel:

- **Register:** you give your details and the hotel writes them down.
- **Login:** you show your ID. You get a **room card that works for 15 minutes** (access token) and a **voucher for a new card** (refresh token).
- **Every request:** you only show the card. Nobody asks for your ID again.
- **Refresh:** the card stopped working? Give the voucher, get a new card **and a new voucher**. Each voucher works once.
- **Logout:** the voucher is cancelled.

| Request | Answer when it works | Typical errors |
|---|---|---|
| `POST /api/auth/register` | 201 and the user | 400 wrong field, 409 already registered |
| `POST /api/auth/login` | 200, access token, user, cookie | 400, 401 |
| `POST /api/auth/refresh` | 200, new access token, user, new cookie | 401 |
| `POST /api/auth/logout` | 204 | none |
| `GET /api/auth/me` | 200 and the user | 401 |

Every error looks the same: `{ "error": { "code", "message", "details" } }`.

## 2. New words

| Word | Simple meaning |
|---|---|
| **Authentication / authorization** | Who are you? / What may you do? |
| **Hash** | A one-way calculation. You can check a password against it, but not read the password from it. |
| **Salt** | Random text mixed into each hash, so two equal passwords get different hashes. bcrypt does this for us. |
| **JWT** | A small text with data and a signature. Everyone can read it; only someone with the secret can make a valid one. |
| **httpOnly cookie** | A cookie that JavaScript in the page cannot read. The browser sends it by itself. |
| **Token rotation** | Each refresh token is replaced when it is used. |
| **Middleware** | A function that runs before the controller, for example a check. |
| **Fail fast** | Stop at the start when a setting is missing, not later in front of a user. |

## 3. Files

All are in `backend/`.

| File | Lines | Job |
|---|---|---|
| `prisma/schema.prisma` | 124-164 | Changed: `UserRole`, `User`, `RefreshToken` |
| `prisma/migrations/20261214130122_create_users_refresh_tokens/migration.sql` | 1-46 | New; it only adds things |
| `src/config/env.js` | 1-75 | New. Checks the settings |
| `src/config/business.js` | 48-52 | Changed: 15 minutes and 7 days |
| `src/lib/errors.js` | 1-57 | New. Errors that a user may see |
| `src/lib/password.js` | 1-24 | New. bcrypt |
| `src/lib/tokens.js` | 1-73 | New. Both kinds of tokens |
| `src/validators/auth.validator.js` | 1-50 | New. The rules for each field |
| `src/middleware/validate.js` | 1-40 | New. Wrong input gives 400 |
| `src/middleware/auth.js` | 1-17 | New. No valid token gives 401 |
| `src/middleware/requireRole.js` | 1-27 | New. Wrong role gives 403 |
| `src/middleware/errorHandler.js` | 1-43 | New. One shape for all errors |
| `src/repositories/user.repository.js` | 1-89 | New |
| `src/repositories/refreshToken.repository.js` | 1-56 | New |
| `src/services/auth.service.js` | 1-159 | New. The login rules |
| `src/services/seedAdmin.service.js` | 1-29 | New. The built-in admin |
| `src/controllers/auth.controller.js` | 1-57 | New. Requests, answers and the cookie |
| `src/routes/auth.routes.js` | 1-27 | New. The URLs |
| `src/app.js`, `src/server.js`, `prisma/seed.js` | all | Changed: they connect the parts |
| `.env.example` | end | Changed: new settings |
| `jest.config.js` | projects | Changed: API tests now need the test database |

**Packages added:** `bcrypt` (password hashes), `jsonwebtoken` (JWT), `cookie-parser` (reads cookies), `helmet` (safe HTTP headers).

## 4. One request, step by step

Rahim logs in with the phone `01712345678`:

1. **Route** (`auth.routes.js`): `/login` first runs `validate(loginSchema)`.
2. **Middleware** (`validate.js` 26-38): the phone looks right. A wrong one would stop here with 400.
3. **Controller**: calls `authService.login`.
4. **Service** (`auth.service.js` 61-72): finds the user by phone and compares the password. Both mistakes give the **same** 401, so the login page does not tell which one was wrong.
5. `issueRefreshToken` (25-34): makes a random token, saves only its **hash**, and returns the real one.
6. `toSession` (37-43): adds a 15-minute access token and the user.
7. **Controller** (`sendSession`, 23): puts the refresh token into the cookie and the rest into the JSON.

## 5. The important parts

### Passwords

- bcrypt with cost 12 takes about half a second on this PC. That is fine for one login and very slow for someone who tries millions.
- bcrypt reads only the first **72 bytes**. A longer password is refused, because two long passwords with the same start would both work. One Bangla letter is 3 bytes.

### The two tokens

| | Access token | Refresh token |
|---|---|---|
| What | JWT | 64 random characters |
| Lives | 15 minutes | 7 days after the last use |
| Where in the browser | In memory (subtask 4) | `httpOnly` cookie, only for `/api/auth` |
| In the database | No | Only its SHA-256 hash |
| Can we cancel it? | No, so it is short | Yes |

**Why SHA-256 here and bcrypt for passwords?** People choose short passwords, so the hash must be slow. The refresh token is long and random and cannot be guessed, so a fast hash is enough.

### `refresh` (80-111): finding a thief

A thief copies Rahim's cookie. Now two people have the same token. The first one to use it gets a new token. When the second one uses the **old** token, we know that two people have it, but not who is the thief. So **all** logins of Rahim end, and only the person who knows the password can come back.

`revokeToken` changes the row only where `revokedAt` is still empty. If 5 requests arrive together, the database lets exactly one through.

### `requireRole` (14-25)

The role is **not** in the token. The check reads it from the database, so a role change by the admin counts at once (your decision).

### The admin

`npm run db:seed` creates the admin from `.env`. If an admin exists, nothing changes, not even the password.

## 6. Beginner vs industrial

Both versions ran the same tests. The beginner version failed 7 of them.

| What happened | Beginner (snapshot lines) | Industrial | Why it matters |
|---|---|---|---|
| **Phone `{"not": ""}` with a correct password logs in** | The value goes directly into the query (127) | Zod accepts only text that looks like a phone number | The worst one. An attacker could try a password without knowing any phone number. |
| Two people register with one NID together | Asks first, then saves (91): the second one gets error 500 | Saves, and the unique index decides: 409 | "Ask first" is never safe alone. |
| 5 refreshes with one token together | Reads, then changes (137-154): all 5 work | One conditional update: exactly 1 works | A thief could hide between the two steps. |
| Password with 73 bytes at login | Accepted for checking | 400 | bcrypt would ignore the extra characters. |
| Sending `"role": "ADMIN"` | Ignored without a message | 400 | A strict list shows mistakes and attacks early. |
| Text that is not a phone number at login | 401 after a database search | 400 before the database | Less work, clearer message. |
| Broken JSON | An HTML page | The same JSON shape as all errors | The frontend can always read the answer. |
| Where is everything? | One file | Route, controller, service, repository | Each part can be tested and changed alone. |

**Pattern used: dependency injection.** `createAuthService({ prisma, jwtSecret, now })` receives what it needs. The problem it solves: tests must move the clock by 7 days without waiting, and must use their own database and secret. Simpler alternative: read `process.env` and `new Date()` inside the service, but then those tests are not possible.

## 7. Tests

| File | What it checks |
|---|---|
| `tests/api/auth.test.js` 68-180 | Register: success, 400 for each field, 409 for each used value, two at the same moment |
| 182-238 | Login: the answer, the cookie, the hash, the same 401 for both mistakes |
| 240-294 | `/me`: 15 minutes, no token, forged tokens, deleted account |
| 296-369 | Refresh: 7 days, rotation, stolen token, 5 at the same moment |
| 371-391 | Logout: only this device |
| `tests/api/authMiddleware.test.js` | 401, 403 and 200 for every role; a role change counts at once; error 500 hides details |
| `tests/integration/seedAdmin.test.js` | One admin, also after two runs |
| `tests/unit/env.test.js` | Missing settings stop the start; messages never show values |

**Arrange-Act-Assert example (329-338):** Arrange: log in on two devices and refresh one. Act: use the old token again. Assert: 401, and the other tokens no longer work.

**Mutation check.** I broke the code on purpose, ran the API tests, and put it back:

| Broken on purpose | Failed tests |
|---|---|
| A refresh token works many times | 3 |
| No alarm for a stolen token | 2 |
| Refresh tokens never end | 1 |
| The role is not checked | 4 |
| Unknown fields are ignored | 1 |

## 8. Results

| Command | Result |
|---|---|
| `npm test` in `backend/` | 251 passed; 67 are new |
| `npm test` in `frontend/` | 11 passed |
| `npm test` in `e2e/` | 2 passed |
| All CI steps for the backend in a clean copy | passed |
| Real server on the test database | Register, login, refresh and the thief alarm worked |

## 9. What is not finished

- **No limit on login tries yet.** It comes in subtask 2 with Redis. Until then, do not put the app online.
- **New accounts stay "not verified".** The email code comes in subtask 2.
- **Changing roles, profile and password** come in subtask 3, the pages in subtask 4.
- **Old refresh tokens stay in the table.** A cleanup job can come with the scheduler in P4.
- **Two browser tabs** can refresh at the same moment and look like a thief. The frontend must refresh only once at a time (subtask 4).

## 10. Try it yourself

First add the new settings to `backend/.env` (see `.env.example`). Then, in `backend/`:

```powershell
npm run db:seed
```

```powershell
npm start
```

In a second terminal:

```powershell
$user = @{ name = 'Rahim Uddin'; email = 'rahim@example.com'; phone = '01712345678'; nid = '1234567890'; password = 'river-boat-42' } | ConvertTo-Json
Invoke-RestMethod http://localhost:3000/api/auth/register -Method Post -ContentType 'application/json' -Body $user | ConvertTo-Json
```

```powershell
$login = Invoke-RestMethod http://localhost:3000/api/auth/login -Method Post -ContentType 'application/json' -Body '{"phone":"01712345678","password":"river-boat-42"}'
Invoke-RestMethod http://localhost:3000/api/auth/me -Headers @{ Authorization = "Bearer $($login.accessToken)" } | ConvertTo-Json
```

The last command shows Rahim, without a password, hash or NID. Run the register command again: now it fails with 409.
