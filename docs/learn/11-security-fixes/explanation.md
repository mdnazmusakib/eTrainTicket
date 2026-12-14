# P2 subtask 4, part 1: Security fixes (backend)

Branch: `feature/user-authentication`. Requirements: R1.4, R1.7, R15.1, R15.2, R21.2. Rules: BR-01, BR-04, BR-31, BR-32.

There is no beginner version this time: each fix is a few lines in code that exists already, so a beginner and an industrial version would be the same.

## 1. The idea

I attacked our own server, with a test database. Most attacks failed, for example SQL injection and fake tokens. Six worked. For each one I first wrote a test that repeats the attack. The test failed on the old code. Then I fixed the code, and the test passed. The tests stay, so a mistake in the future cannot open the hole again without notice.

## 2. New words

| Word | Meaning |
|---|---|
| Token version | A number in the user's row and in every token. Add 1 to the user, and all old tokens are invalid. |
| Brute force | Trying many passwords until one works. |
| Timing attack | Learning a secret from how long an answer takes. |
| Fallback | A second, simpler way that works while the first one is broken. |
| Regression test | A test for a fixed bug, so that it cannot come back. |

## 3. The six fixes

| # | The attack | The fix | Where (in `backend/src/`) |
|---|---|---|---|
| 1 | After a password change, a thief's access token still worked for up to 15 minutes. A login in the same second could even stay for 7 days. | Token version | `services/auth.service.js` 41-52, 128-131, 160-165, 187-199 |
| 2 | 100 IP addresses could try 500 passwords per minute on one account. | 10 wrong logins per 15 minutes for each phone number | `auth.service.js` 94-95, 105-106 |
| 3 | Without Redis there were no limits at all. | A fallback store in memory | `lib/rateLimiter.js` 53-60, `lib/memoryWindowStore.js` |
| 4 | Someone could write a message into the "name" and let our server send it to a stranger. | Strict names, no name in code emails, 5 code emails per hour to one address | `validators/fields.js` 19-33, `lib/messages.js` 8-16, `services/oneTimeCode.service.js` 47-50 |
| 5 | A strange cookie, or the token of a deleted user, gave error 500. | 401 for both | `controllers/sessionCookie.js` 31-39, `auth.service.js` 193-196 |
| 6 | The login answered in 4 ms for an unknown phone and in 442 ms for a known one. So anyone could find out who has an account. | The slow password check always runs | `lib/password.js` 15-31 |

## 4. The token version, step by step

1. Rahim has `tokenVersion = 0`. A login gives an access token with `version: 0`, and a `RefreshToken` row with `tokenVersion = 0`.
2. A thief copies the access token.
3. Rahim changes the password. In one transaction the server saves the new hash, sets `tokenVersion = 1`, deletes the old refresh tokens and saves a new one with version 1.
4. The thief sends the old token. `identify` reads the user: version 1 in the database, version 0 in the token, so the answer is 401.
5. Rahim's browser got a token with version 1 in step 3 and stays logged in.

**Why does the refresh token also have the number?** A login needs about 0.4 seconds for bcrypt. If the password changes during that time, the login saves its row *after* the old rows were deleted. The row now contains the version from the moment when the password was read (0), so it is invalid from the start. No lock is needed.

**The price:** every request of a logged-in user reads one row of `User` by its id. We already did that for roles. Now the role comes from the same query, so `requireRole` and `requireVerified` ask the database nothing.

**Alternatives:** shorter tokens (5 minutes, the hole stays but is smaller), or a list of blocked tokens in Redis (does not work when Redis is down).

## 5. The other important parts

**Count first, then check the password (`login`, 93).** `hit` counts every try. A correct password calls `reset`. If we counted only after a wrong password, 100 guesses sent together would all pass the check before the first one is counted. Unknown phone numbers are counted too, otherwise the limit would show which numbers have an account.

**The cost of this limit:** someone who knows your phone number can send 10 wrong passwords and block your login for up to 15 minutes. People who are already logged in notice nothing. This is the usual trade-off: a short wait is better than a stolen account.

**The memory store (`memoryWindowStore.js`).** Until now it was only a test helper. It has the same two functions as the Redis store, and the same tests run on both. New: it keeps at most 10,000 keys, because an attacker can invent new keys and fill the memory. It forgets everything at a restart and does not share its numbers with a second server. That is fine for the short time without Redis.

**The name rule (`fields.js`).** `\p{L}` means "a letter in any language" and `\p{M}` means "a sign on a letter". Bangla needs both: in "রহিম", the vowel signs are `\p{M}`. Digits, `/`, `:`, `<` and line breaks are refused, so no link and no message fits. "Open evil.example now" is still a possible name, because dots are allowed ("Md. Karim"). That is why the code email no longer contains the name.

**My own mistake, found while writing:** my first name pattern checked "only allowed signs" and "at least one letter" in one expression. With 90,000 letters and one wrong sign at the end, such a pattern can work for minutes and block the server (ReDoS). Two simple patterns have no such problem. A test checks it.

**The fake hash (`password.js`).** For an unknown phone, bcrypt compares with the hash of a random text. The result does not matter, only the time. The function still answers `false`.

## 6. What happens on failure

| Situation | Answer |
|---|---|
| Old token after a password change, or a deleted user | 401, the app goes to the login page |
| 11th wrong login for one phone number | 429 with `Retry-After` |
| 6th code email in an hour to one address | 429 with `Retry-After` |
| Redis does not answer | The app works, the limits are counted in memory, one warning per request in the log |

## 7. Tests

`tests/api/attacks.test.js` (Jest + Supertest, the real test database, a fake mailer). Each `describe` is one fix. The clock is a variable, so "15 minutes later" needs no waiting.

- **Many IP addresses:** the test switches on `trust proxy`, so a request can name its own address. The real app does not trust that header.
- **The slow login:** a real race is different in every run. So the test builds the result of the race: it saves the old row again after the password change. Then it expects 401.
- **The timing test** compares two times from the same PC and only expects "at least half". An exact number would fail on a busy PC.

Changed tests: `profile.test.js` now builds its token with the user's current version, like a real login does. `rateLimiter.test.js` is stricter than before: without Redis the limit must still work. No test was weakened or removed.

## 8. Results

| Check | Result |
|---|---|
| The attack tests on the old code | 18 failed |
| `npm test` in `backend/` | 392 passed, 8 skipped (they need a real Redis) |
| `npm run test:redis` | 16 passed on Upstash |
| Frontend tests, browser tests | 11 passed, 2 passed |
| 11 bugs planted on purpose, in a copy | the tests caught all 11 |
| 100 wrong logins at once from 100 addresses | 10 were checked, 90 got 429 |
| Login with the old password during a password change | 0 of 10 survived (before: 1 of 10) |
| Login time, known and unknown phone | 439 ms and 441 ms (before: 442 ms and 4 ms) |

## 9. What is not finished

- **Phone and NID squatting (accepted):** someone can register with the phone number or NID of another person. We cannot check them without an SMS service and the government's NID service (BR-01, BR-03).
- **Two refreshes at the same time** with one cookie still look like a thief and log the user out. The 10-second rule for that comes in part 2, together with the pages that refresh.
- **P9:** behind Render and Vercel, Express must know the real IP address (`trust proxy`), or all users share one limit.

## 10. Try it yourself

In `backend/`:

```powershell
npx jest --runInBand tests/api/attacks
```

Then change the password check back: in `src/services/auth.service.js`, line 194, remove `|| user.tokenVersion !== token.tokenVersion`. Run the command again: three tests of group 1 turn red. Undo the change.

## Questions for you

1. Why is the number in the token not enough? Why must the server also read the user's row?
2. Why do we count a login before we check the password?
3. What would an attacker learn if unknown phone numbers were never limited?
