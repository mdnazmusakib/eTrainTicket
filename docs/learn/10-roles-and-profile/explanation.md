# P2 subtask 3: Roles, profile and password (backend)

**Date:** 2026-12-14 · **Branch:** `feature/user-authentication` · **Requirements:** the API parts of R1.6, R21.1 and R21.2 (BR-01, BR-04, BR-05, BR-32, BR-36); all "In Progress", because the pages come in subtask 4

**Two versions:** [beginner/profile.beginner.js](beginner/profile.beginner.js) has known security bugs, so use it only for reading. The admin part has one version: the beginner and the industrial code would be almost the same.

## 1. The idea with a small example

Think of a bank. Changing your name on a letter is easy. But to change your phone number, the bank asks for your PIN **and** sends a code to the new number. Two questions are answered: "Is it really you?" and "Is it really your number?"

| Request | What it does | Typical errors |
|---|---|---|
| `GET /api/admin/users?phone=01712345678` | Finds one user | 400, 401, 403, 404 |
| `PATCH /api/admin/users/7/role` with `{ "role": "TTE" }` | Changes the role | 400, 403 (admin's own role), 404, 409 (not verified) |
| `PATCH /api/profile` with `{ "name": "..." }` | Changes the name | 400 |
| `POST /api/profile/email` with `{ "email", "currentPassword" }` | Sends a code to the new address: 204 | 400 wrong password, 409, 429, 503 |
| `POST /api/profile/email/confirm` with `{ "code" }` | Changes the email | 400 wrong code, 409 |
| `POST /api/profile/phone` and `/phone/confirm` | The same, with a simulated SMS | the same, without 503 |
| `PUT /api/profile/password` with `{ "currentPassword", "newPassword" }` | Changes it, and answers like a login | 400, 429 |
| `GET /api/sms` | Your newest 20 simulated SMS | 401 |

## 2. New words

| Word | Simple meaning |
|---|---|
| **Re-authentication** | Asking for the password again, although the user is logged in |
| **Pending change** | A new value that waits for its code |
| **Callback** | A function that you give to another function. It runs later, at the right moment. |
| **Safe by default** | If someone forgets something, the result is "closed", not "open" |

## 3. Files

All are in `backend/`.

| File | Lines | Job |
|---|---|---|
| `prisma/schema.prisma` | 168-208 | Changed: two new purposes, `newValue`, `SmsLog` |
| `prisma/migrations/20261214155118_add_contact_changes_sms_log/migration.sql` | 1-30 | New; it only adds things |
| `src/services/admin.service.js` | 1-59 | New. The role rules |
| `src/services/profile.service.js` | 1-184 | New. The profile rules |
| `src/services/oneTimeCode.service.js` | 1-98 | New. The code part of the old `verification.service.js`, now for every purpose |
| `src/services/verification.service.js` | 1-82 | Changed: uses the new service. It behaves as before. |
| `src/services/auth.service.js` | 172-222 | Changed: `isPasswordOf`, `setPassword` |
| `src/repositories/smsLog.repository.js` | 1-24 | New |
| `user`, `otp`, `refreshToken` repositories | | Changed: new small functions. `withUniqueCheck` now protects create **and** update. |
| `src/lib/messages.js`, `src/lib/smsSender.js` | 1-42, 1-23 | New. The texts, and the simulated SMS |
| `src/controllers/sessionCookie.js` | 1-41 | New. The cookie code, moved out of the auth controller, because two controllers need it |
| `src/validators/fields.js` | 1-55 | New. The field rules, moved out of the auth validator |
| `admin` and `profile` route, controller, validator | | New |
| `src/middleware/validate.js` | 19-41 | Changed: can also check the URL |
| `src/config/business.js`, `src/lib/errors.js`, `src/app.js` | | Changed: limits, 2 errors, connections |

**Packages added:** none.

## 4. One change, step by step

Rahim wants a new email address:

1. **Request** (`requestEmailChange`, 88): the password is checked first (`checkPassword`, 34). This counts as one of 5 tries per minute.
2. Is the address free? If not: 409.
3. `oneTimeCodeService.send` (45) saves the code **and the new address** in one row, and sends the code to the **new** address. Rahim's account is unchanged.
4. **Confirm** (`confirmEmailChange`, 105): `use` (68) checks the code. Then one transaction deletes the code and saves the new address.
5. The **old** address gets a short notice. It does not contain the new address.

## 5. The important parts

### One code service, three uses

`use({ userId, purpose, code }, apply)` gets a callback. The service knows how to check a code. The caller knows what happens next: verify, new email or new phone. So the hard part (5 tries, no double use) exists only once.

### The admin routes (`admin.routes.js`, 27)

`router.use(auth, requireRole('ADMIN'))` protects the **whole** router. A new admin route is closed from the first moment.

### No user id in the profile URLs

The id always comes from the token. If the URL were `/api/users/7/profile`, someone would try `/8/`.

### A password change (`setPassword`, 194)

One transaction does four things: save the new hash, end all logins, cancel waiting email and phone changes, and create a new login for this device.

**A trap:** in subtask 1 we built an alarm. If an old, *revoked* token comes back, all logins end. After a password change, Rahim's other phone still has its old token and will use it. With "revoke", the alarm would also log out the device where the password was just changed. So we **delete** these tokens. An unknown token simply gets 401.

### Why is a wrong current password not 401?

For the frontend, 401 means "your login ended, get a new one". But Rahim's login is fine. Only the typed password is wrong, so it is 400.

## 6. Beginner vs industrial

Both versions ran the same tests. The beginner version failed 8 of them.

| What happened | Beginner (snapshot lines) | Industrial | Why it matters |
|---|---|---|---|
| **A thief's email change still works after the owner changes the password** | Forgets the waiting codes (100-117) | Cancels them in the same transaction | The thief could still take the account. |
| **The password can be guessed without a limit** | No limit (16-23) | 5 tries per minute, for all forms together | An open browser is enough to start guessing. |
| The other phone logs out this device | Revokes the tokens (107-110) | Deletes them | See the trap above. |
| Someone takes the address before the code: error 500 | Asks first, then saves (32, 49-63) | The unique index answers 409 | "Ask first" is never safe alone. |
| The notice cannot be sent: error 500, but the change is saved | Not handled (61, 112) | Logged, the answer is 200 | The answer must be true. Two tests failed for this. |
| The code cannot be sent: error 500 | Not handled (44) | 503 with a message | The user knows what to do. |
| 409 without the field name | Only a message (36) | `details.email` | The form can mark the right field. |

## 7. Tests

| File | What it checks |
|---|---|
| `tests/api/admin.test.js` 40-66 | 401 without a login, 403 for each of the 4 other roles on both routes |
| 68-93 | Search: found, 404, 400, and no NID in the answer |
| 95-149 | Roles: give and take away, no ADMIN, the admin's role is fixed, unverified users |
| `tests/api/profile.test.js` 89-113 | Name; every other field is refused |
| 115-218 | Email: code, notice, taken addresses, mistyped email, broken mail server |
| 220-290 | Phone and SMS; each user sees only their own messages |
| 292-317 | Both limits |
| 319-384 | Password: hash, other devices, the thief's change |

**Helper:** `tests/helpers/testUsers.js` creates users directly in the database, because a real registration takes about half a second.

**Mutation check.** I broke a copy of the code on purpose and ran these tests. Every mistake was found:

| Broken on purpose | Failed tests |
|---|---|
| Any role may use the admin API | 8 |
| The admin's role can change | 1 |
| Staff role without a verified email | 1 |
| No limit for password tries | 1 |
| The current password is not checked | 3 |
| Other logins stay after a password change | 1 |
| Other logins are revoked instead of deleted | 1 |
| Waiting changes survive a password change | 1 |
| Everyone can read every SMS | 1 |
| A new email does not verify the account | 1 |

## 8. Results

| Command | Result |
|---|---|
| `npm test` in `backend/` | 364 passed (68 new), 7 skipped (they need a real Redis) |
| `npm run test:redis` (Upstash) | 13 passed |
| `npm test` in `frontend/` | 11 passed |
| `npm test` in `e2e/` | 2 passed |
| All backend CI steps in a clean copy, without the Redis container | passed |

## 9. What is not finished

- **The pages** (admin, profile, SMS inbox) come in subtask 4.
- **Another device can work for up to 15 minutes** after a password change, until its access token ends.
- **A gap, closed in the next task:** a login in the same moment as the password change could survive. I first called it very small, but in a test it happened in 1 of 10 tries. See [11-security-fixes](../11-security-fixes/explanation.md).
- **The admin cannot see a list of all staff.** They can only search by phone number.
- **The simulated SMS shows codes in plain text.** That is only acceptable because it is a simulation.
- **Counter portal (R1.8):** only the check exists. The portal comes in P8.

## 10. Try it yourself

In `backend/`:

```powershell
npm install
```

```powershell
npx prisma generate
```

```powershell
npm start
```

In a second terminal, log in with a user that exists (here Karim from subtask 2):

```powershell
$api = 'http://localhost:3000/api'
$login = Invoke-RestMethod $api/auth/login -Method Post -ContentType 'application/json' -Body '{"phone":"01812345678","password":"river-boat-42"}'
$headers = @{ Authorization = "Bearer $($login.accessToken)" }
```

Ask for a new phone number, and read the simulated SMS:

```powershell
Invoke-RestMethod $api/profile/phone -Method Post -Headers $headers -ContentType 'application/json' -Body '{"phone":"01912345678","currentPassword":"river-boat-42"}'
(Invoke-RestMethod $api/sms -Headers $headers).messages | Format-List
```

Put your code in place of `123456`:

```powershell
(Invoke-RestMethod $api/profile/phone/confirm -Method Post -Headers $headers -ContentType 'application/json' -Body '{"code":"123456"}').user
```

The answer shows the new number. From now on, Karim logs in with `01912345678`.

Karim is not an admin, so this must fail with "You are not allowed to do this."

```powershell
Invoke-RestMethod "$api/admin/users?phone=01912345678" -Headers $headers
```
