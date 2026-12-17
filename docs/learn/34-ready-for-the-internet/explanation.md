# Task 34: ready for the internet (P9 part 1)

Date: 2026-12-17. Requirements: R15.2 and DB5 (logs). Rules: BR-28, BR-32, and the two sections "Emails and SMS stay in the app" and "Safe on the internet" in `BUSINESS_RULES.md`. Decisions: AD-96 to AD-102.

On your PC, the browser talks to your server directly. Online, it looks like this:

```
browser -> Vercel (website) -> Render (entrance) -> our server -> database
```

This changes seven things.

## 1. Who is the visitor? (`backend/src/middleware/clientIp.js`)

A limit like "20 logins per minute" counts for one IP address. But our server only sees the last one in the row, Render. So all visitors would share one limit.

Vercel writes the real address into the header `X-Forwarded-For`. But a header is only text, and **anybody can write one**. Render has a public address, so an attacker could go around Vercel and invent a new address for every request.

So Vercel also sends a secret. Only with the right secret do we believe the address.

| Line | What it does |
|---|---|
| 6 | `toHash` makes a text of any length 32 bytes long |
| 29 to 31 | compares the secret. `timingSafeEqual` always takes the same time, so nobody can guess the secret letter by letter. It needs the same length, so we compare hashes |
| 37 | the first address is the visitor. Servers on the way add theirs at the end |
| 40 to end | visitor address with the secret, and else the address of the connection |

**Example:** Rahim (203.0.113.1) and Nila (203.0.113.2) use the website. Rahim tries 20 wrong passwords. Try 21 gets 429. Nila can still log in. An attacker without the secret sends 100 invented addresses: all of them count as one.

## 2. Logs without personal data (`backend/src/lib/logger.js`)

When a database command fails, Prisma puts the whole request into the error: name, email, phone, NID. `console.error(error)` prints all of it.

- `HIDDEN` (line 2): patterns and what the log shows instead, for example `[email]` and `[number]`.
- `describeError` (line 25): for database errors only the **last line**, which says what went wrong. The lines before have the values. `meta` and `cause` are never printed.
- `write` (line 41): makes `info`, `warn` and `error` from one function.

`eslint.config.js` does not allow `console` in `src/`. So nobody can forget the logger.

The limit: a name in a normal text cannot be recognised. So never write a name into a log text.

## 3. Strict settings (`backend/src/config/env.js`)

`ONLINE_CHECKS` (line 57) counts only when `NODE_ENV` is `production`. Without it, the online server would start with `http://localhost:5173` as the website, and only the payment would go wrong, much later. Now it stops at once and names the setting, never its value.

## 4. No real emails, and the code in a pop-up

- `createDemoMailer()` in `mailer.js` sends nothing. `emailSender.js` already saves every email, and you read it on `/email`. The rest of the app does not see a difference: this is why the mailer was an own part.
- `POST /api/auth/register` and `.../verify-email/resend` answer with `emailCode`. `AuthContext` keeps it in memory, and `CodeDialog.jsx` shows it.
- "Use this code": `VerifyEmailPage` gives the field a new `key`. For React, a new key is a new field, so it starts with the chosen code.

**Know this:** before, the code proved that the mailbox is yours. Now it proves nothing, because we show it to everybody who registers. This is your decision for this project. A real app must not do it.

## 5. A clean stop (`backend/src/lib/stopServer.js`)

At every new version, Render sends the signal SIGTERM to the old server and starts a new one.

1. Line 34: `io.close()` closes the live lines, takes no new requests and waits for the open ones. `stopJobs()` waits for the running jobs.
2. Line 36: only then the database closes.
3. Line 30: after 25 seconds it stops in any case.

## 6. Two health addresses

| Address | Question | Who asks |
|---|---|---|
| `/api/health` | Is the server running? | Render. No answer = restart |
| `/api/health/ready` | Does the database answer? | We, after a new version |

Why not one? When the database is down, Render would restart a healthy server again and again.

## 7. The website: live line and page files

- Vercel cannot pass on the live line of the seats. So `liveSeats.js` opens it directly to Render (`LIVE_URL`, since part 4 `SERVER_HOST`). `seatUpdates.js` allows only our website: the browser writes `Origin`, and a page cannot change it. The setting `cors` is not enough, because WebSockets ignore it.
- `lazy(() => import('...'))` in `AppRoutes.jsx` makes an own file for each page. First load: **457 KB before, 287 KB now** (production build, not compressed).
- The names of these files change with every version. An old tab asks for a file that is gone, and `PageErrorBoundary.jsx` shows "Reload". It is a class, because React has no hook for this.

## Beginner and industrial

| | Beginner (in `beginner/`) | Industrial |
|---|---|---|
| Visitor address | believes the header of everybody | only with the secret, and only a real address |
| What can go wrong | an invented address for every request, so no limit works | without the secret, all share one limit |
| Log text | hides emails and phone numbers | also NID, tokens and passwords in addresses |
| Log of an error | the whole error object, with the values inside | name, code, reason and the place in the code |
| Forgotten place | nobody sees it | ESLint stops it |

The other parts have one version only: a beginner version would look almost the same.

## Tests

| File | What it proves |
|---|---|
| `tests/api/clientIp.test.js` | own limits for two visitors; invented addresses do not help |
| `tests/integration/logger.test.js` | three **real** database errors without personal data in the log |
| `tests/unit/env.test.js` | wrong online settings stop the server; no mail server online |
| `tests/api/stopServer.test.js` | the open request gets its answer before the database closes |
| `tests/api/health.test.js` | "not ready" without a database, also when it hangs |
| `tests/api/seatUpdates.test.js` | another website cannot open the live line |
| `auth.test.jsx`, `UserMenu.test.jsx`, `PageErrorBoundary.test.jsx` | pop-up, SMS link, "Reload" |
| `e2e/tests/account.spec.js` | the whole way in a real browser |

**Planted bugs:** 8 of 8 found. One of them was the beginner version of the visitor address: 4 of 6 tests failed.

**A lesson from this task:** `NODE_ENV=development` is set in Windows on this PC. `npm run build` then makes the bigger developer version. The first measured size (745 KB) was wrong for this reason. Vercel does not have this setting.

## Not finished here

That the address is right behind the real Vercel and Render can only be tested online. This comes in part 4. Vercel needs this in `vercel.json` then:

```json
{
  "routes": [
    {
      "src": "/api/(.*)",
      "dest": "https://OUR-SERVER.onrender.com/api/$1",
      "transforms": [
        {
          "type": "request.headers",
          "op": "set",
          "target": { "key": "x-origin-secret" },
          "args": "$ORIGIN_SECRET",
          "env": ["ORIGIN_SECRET"]
        }
      ]
    }
  ]
}
```

Source: [Rewrites on Vercel](https://vercel.com/docs/routing/rewrites).
