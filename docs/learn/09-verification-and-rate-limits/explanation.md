# P2 subtask 2: Email codes and rate limits (backend)

**Date:** 2026-12-14 · **Branch:** `feature/user-authentication` · **Requirements:** R1.3, R15.1, R15.3 and the login, register and code part of R15.2 (BR-01, BR-02, BR-31, BR-32). R1.3, R15.1 and R15.3 are Done (confirmed 2026-12-14)

**Two versions:** [beginner/verification.beginner.js](beginner/verification.beginner.js) and [beginner/rateLimiter.beginner.js](beginner/rateLimiter.beginner.js). They have known security bugs, so use them only for reading.

## 1. The idea with a small example

**The email code** is like a letter with a secret number. Only the person who can open the mailbox can read it. If Rahim types the right number, we know that the address is his.

**The rate limit** is like a guard with a notebook at a door. The guard writes down the time of each visit. "You came 5 times in the last 60 seconds. Please wait 40 seconds."

| Request | Answer when it works | Typical errors |
|---|---|---|
| `POST /api/auth/register` | 201, and an email with a code | 400, 409, 429 |
| `POST /api/auth/verify-email` with `{ "code": "123456" }` | 200 and the user | 400 wrong code, 401, 409 already verified |
| `POST /api/auth/verify-email/resend` | 204, and a new email | 401, 409, 429, 503 email not sent |

| Limit | How many | Who is counted |
|---|---|---|
| Login | 5 per minute | IP address |
| Register | 10 per hour | IP address |
| Code emails | 3 per 10 minutes, the first one included | user |

## 2. New words

| Word | Simple meaning |
|---|---|
| **OTP** | One-time password: a code that works once and only for a short time |
| **HMAC** | A hash that needs a secret key. Without the key, nobody can calculate it. |
| **Redis** | A very fast store in memory. Good for data that may get lost. |
| **Sorted set** | A Redis list in which every entry has a number. Our number is the time. |
| **Lua script** | A small program that Redis runs itself, as **one** step |
| **Sliding window** | "In the last 60 seconds", counted from now, not from the start of a minute |
| **429** | The HTTP status "too many requests". `Retry-After` says how many seconds to wait. |
| **Fail open** | If the guard is ill, the door stays open |

## 3. Files

All are in `backend/`.

| File | Lines | Job |
|---|---|---|
| `prisma/schema.prisma` | 167-188 | Changed: `OtpPurpose` and `OtpCode` |
| `prisma/migrations/20261214140109_create_otp_codes/migration.sql` | 1-20 | New; it only adds things |
| `src/config/business.js` | 54-67 | Changed: minutes, tries and limits |
| `src/config/env.js` | 1-87 | Changed: `REDIS_URL` and `SMTP_...` |
| `src/lib/rateLimiter.js` | 1-77 | New. Decides: pass, 429, or "Redis is down" |
| `src/lib/redisWindowStore.js` | 1-51 | New. The Lua script |
| `src/lib/redis.js` | 1-41 | New. The connection |
| `src/lib/mailer.js` | 1-45 | New. Sends an email |
| `src/lib/errors.js` | 1-93 | Changed: 3 new errors |
| `src/middleware/rateLimit.js` | 1-20 | New. User or IP address? |
| `src/middleware/requireVerified.js` | 1-25 | New. Booking uses it from P4 |
| `src/middleware/errorHandler.js` | middle | Changed: the `Retry-After` header |
| `src/repositories/otp.repository.js` | 1-60 | New |
| `src/services/verification.service.js` | 1-137 | New. The rules for the codes |
| `src/services/auth.service.js` | 61-67 | Changed: sends the first code |
| Route, controller, validator, `app.js`, `server.js` | | Changed: they connect the parts |
| `.env.example`, `package.json` | | Changed: new settings, `npm run test:redis` |
| `.github/workflows/ci.yml` (project folder) | | Changed: a Redis container, values for the browser tests |

**Packages added:** `nodemailer` (sends email), `redis` (talks to Redis).

## 4. One request, step by step

Rahim is logged in and sends the code `123456`:

1. **Route:** `auth` checks the token, then `validate` checks for 6 digits.
2. **Service** (`verifyEmail`, 105): is the account still unverified? If not: 409.
3. The service calculates the HMAC of `123456` (`hashCode`, 40).
4. **Repository** (`takeTry`, 30): one command says "add 1 to `attempts`, but only if it is below 5 and the code is not too old", and returns the saved hash.
5. The hashes are different? 400. The try is already counted.
6. They are equal: one transaction (120) deletes the code **and** marks the user as verified.

## 5. The important parts

### Why not a normal hash?

There are only 1,000,000 codes. A computer hashes all of them in seconds. So if someone steals the table, a normal hash hides nothing. HMAC also needs our secret key, and the key is not in the database. (A refresh token is long and random, so a normal hash was enough there.)

### Count first, then compare

Imagine 20 wrong guesses at the same moment. If we read `attempts`, compare, and then write, all 20 read `0` and all 20 are checked. Here, each guess must first **take a try** from the database, and the database gives out only 5.

### The sliding window (`redisWindowStore.js`, 8-27)

```
limit 5 in 60 seconds
second:   0   59 59 59 59   60            61
          ok  ok ok ok ok   ok (0 is old)  429
```

The script does four things in Redis: remove old times, count, add the new time, and set an end time so that Redis cleans up alone. Nothing can happen between these steps. Refused requests are not counted.

The time comes from our server, not from Redis. So the tests can move the clock. With several servers, their clocks must be about the same.

### When Redis does not answer (`rateLimiter.js`, 49-74)

The limiter waits at most 1 second. Then it writes a warning and lets the request pass. People can still log in and book. The price: without Redis, there is no limit for logins. The 5 tries per code still count, because they are in PostgreSQL.

### When the email cannot be sent

- **At registration:** the account exists, so the answer is still 201. The user can ask for a new code.
- **At "send again":** 503 with a clear message.

## 6. Beginner vs industrial

Both versions ran the same API tests. The beginner version failed 4 of them.

| What happened | Beginner (snapshot lines) | Industrial | Why it matters |
|---|---|---|---|
| **20 wrong guesses together counted as 1 or 2** | Reads, compares, then writes (`verification` 46-56) | The database counts first | An attacker could try many more than 5 codes. |
| The saved hash can be solved | Plain SHA-256 (10-12) | HMAC with a key | A stolen table would show every code. |
| 5 logins at second 59 and more at second 60 | Counts from a fixed start (`rateLimiter` 14-18) | Sliding window | Twice the limit in two seconds. |
| Mail server down: error 500 | No handling (33-37) | 503 and a message | The user knows what to do. |
| The code can be predicted | `Math.random()` (22) | `crypto.randomInt` | `Math.random()` is not made for secrets. (No test can show this.) |
| Restart or a second server | Counts in its own memory | Counts in Redis | Each server would have its own limit, and the list grows forever. |

**Pattern used: adapter.** The service only knows `mailer.send(...)`, and the limiter only knows `store.hit(...)`. The problem it solves: tests need no internet, and Brevo can replace Ethereal later without a change in the service. Simpler alternative: use Nodemailer directly in the service, but then every test would need a mail server.

## 7. Tests

| File | What it checks |
|---|---|
| `tests/api/verification.test.js` 70-182 | Right, wrong, late, replaced and used codes; 5 tries; 20 guesses together |
| 184-196 | 3 emails in 10 minutes |
| 198-224 | Broken mail server |
| `tests/api/rateLimit.test.js` 35-94 | The real routes: 429, `Retry-After`, the sliding window, 10 logins together |
| 96-138 | User or IP address |
| 140-157 | `requireVerified`: 403 and 200 |
| `tests/integration/windowStore.test.js` | The same 6 tests for the memory version and for real Redis, plus 1 only for Redis |
| `tests/unit/rateLimiter.test.js` | Redis broken, too slow, or not running |

**Helpers:** `testApp.js` builds the real app with a fake mailer, `memoryWindowStore.js` replaces Redis, and `testRedis.js` is `npm run test:redis`.

**Why the same tests twice?** Most tests use the memory version. If it behaved differently from Redis, they would prove nothing. On your PC the Redis part is "skipped". In CI it must run: without Redis, the file fails.

**Mutation check.** I broke the code on purpose, ran the tests, and put it back:

| Broken on purpose | Failed tests |
|---|---|
| Unlimited tries for a code | 2 |
| Codes never expire | 1 |
| No limit for code emails | 1 |
| Redis down blocks everyone | 3 |
| No limit for logins | 3 |
| Only the IP address counts | 2 |
| Unverified users may pass | 1 |

This also found a mistake in a test: when it failed, it did not close its Redis client, and Jest never ended. Now it closes the client in `finally`.

## 8. Results

| Command | Result |
|---|---|
| `npm test` in `backend/` | 296 passed, 7 skipped (they need a real Redis) |
| `npm test` in `frontend/` | 11 passed |
| `npm test` in `e2e/` | 2 passed |
| The backend CI steps in a clean copy, without the Redis container | passed |
| Real server with Redis and mail server switched off | Register 201, login 200, "send again" 503 |
| `npm run test:redis` (Upstash) | 13 passed: the Lua script works on a real Redis |

**Not tested yet:** an email through a real mail server (Ethereal). Section 10 shows how to try it.

**A bug found by Sakib:** `npm run test:redis` first stopped with `ERR_PACKAGE_PATH_NOT_EXPORTED`. A package can list in `exports` (in its `package.json`) which of its files others may load. Jest lists `jest/bin/jest`, but `testRedis.js` asked for `jest/bin/jest.js`. Lesson: the script had only been tried without `REDIS_URL`, so this line had never run.

## 9. What is not finished

- **Limits for seat holds and search** come with those features (P4, P3).
- **SMS codes and the dev inbox** come in subtask 3, the pages in subtask 4.
- **Behind Vercel and Render (P9),** the server sees the address of the proxy, not of the user. Then all users would share one limit. Express needs the right `trust proxy` setting there.
- **Development and demo share one free Upstash database.** They use the same key names, so their limits are shared too. Change the prefix in P9 if this is a problem.
- **The key for the codes is `JWT_SECRET`.** If you change it, open codes stop working. People just ask for a new one.

## 10. Try it yourself

1. Create a free Redis database on [upstash.com](https://upstash.com) and copy the address that starts with `rediss://` to `REDIS_URL` in `backend/.env`.
2. Click "Create Ethereal Account" on [ethereal.email](https://ethereal.email) and copy the SMTP values to `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASSWORD`.
3. Stop your running server with Ctrl+C. Then, in `backend/`:

```powershell
npm install
```

```powershell
npx prisma generate
```

```powershell
npm run test:redis
```

It must show 13 passed tests. Then:

```powershell
npm start
```

In a second terminal, register and log in:

```powershell
$user = @{ name = 'Karim Ahmed'; email = 'karim@example.com'; phone = '01812345678'; nid = '1234567890123'; password = 'river-boat-42' } | ConvertTo-Json
Invoke-RestMethod http://localhost:3000/api/auth/register -Method Post -ContentType 'application/json' -Body $user | ConvertTo-Json
```

```powershell
$login = Invoke-RestMethod http://localhost:3000/api/auth/login -Method Post -ContentType 'application/json' -Body '{"phone":"01812345678","password":"river-boat-42"}'
$headers = @{ Authorization = "Bearer $($login.accessToken)" }
```

The server log shows a link to the email. Open it, and put your code in place of `123456`:

```powershell
Invoke-RestMethod http://localhost:3000/api/auth/verify-email -Method Post -Headers $headers -ContentType 'application/json' -Body '{"code":"123456"}' | ConvertTo-Json
```

Now `isVerified` is `true`. To see the limit, try 6 wrong logins. The last one must show 429:

```powershell
1..6 | ForEach-Object { curl.exe -s -o NUL -w "%{http_code}\n" -X POST -H "Content-Type: application/json" -d "{}" http://localhost:3000/api/auth/login }
```

The first ones show 400, because `{}` has no phone number. They count too. If you logged in less than a minute ago, 429 comes one request earlier.
