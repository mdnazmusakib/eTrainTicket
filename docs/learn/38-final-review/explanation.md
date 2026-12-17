# Task 38: final review and code map (P9 part 5)

Date: 2026-12-17. Requirements: R16, R17, R23, R28, R29, R30. No new feature.

## 1. The code map (R17)

**The problem:** the project has more than 450 JavaScript files. Nobody sees from a list of files what depends on what.

**The idea:** a **knowledge graph** has dots and lines. A dot is a file or a function. A line says "imports" or "calls". Graphify reads the code like a grammar teacher reads a sentence, and does not run it. This is called **static analysis**.

Example: `health.service.js` has the line `require('../repositories/health.repository')`. In the map, this is one line between two dots.

| Word | Meaning | Share |
|---|---|---|
| `EXTRACTED` | the line is really written in the code | 93% |
| `INFERRED` | Graphify has concluded it, so it can be wrong | 7% |

**How I kept it safe**

| What | Why |
|---|---|
| An own folder, `D:\tools\graphify` (a Python **virtual environment**) | It is like `node_modules`: the packages of this tool touch nothing else. To remove the tool, delete the folder |
| A copy with only the files that Git knows | The project folder also has `.env` files. What is not there cannot get into the map |
| `--code-only` and `GRAPHIFY_BACKEND=none` | No AI. The code does not leave the PC |
| No `graphify install` | It would change the settings of Claude Code |
| A search in the three files afterwards | The project is public. No secret, no user name and no path of the PC is in them |

**What the map tells us**

- The dot with the most lines is `authorizedRequest()` (90). Every page with a login uses it, so a mistake there breaks nearly everything. It has its own tests (`session.test.js`).
- On the server it is the error class `ConflictError` (54), and `createServices()` (43), which connects all services. That is the job of `container.js`.
- There are no import cycles (A needs B, and B needs A).

How to open it, ask it and make it again: [docs/graph/README.md](../../graph/README.md).

## 2. The health query moved (R28.1)

Our rule: only repositories talk to the database. I searched the whole backend, and one place broke the rule.

| | Before | After |
|---|---|---|
| `health.service.js` | had the SQL `SELECT 1` itself | calls `pingDatabase(prisma)` |
| `health.repository.js` | did not exist | has the SQL |

**One version of the code, no beginner copy:** it is one line. Both versions would be the same.

- `backend/src/repositories/health.repository.js`, lines 8 to 10: `pingDatabase(db)` asks the smallest possible question. It returns nothing. When the database does not answer, it throws.
- `backend/src/services/health.service.js`, line 20: waits for the answer for at most 2 seconds. On an error it says `false`.

**Who calls it:** Render or the deployment asks `/api/health/ready`, then route, controller, `isReady()`, `pingDatabase()`.

**Is this one line worth it?** The program does the same as before. But now the rule has no exception, so one search can check it.

**Tests:** no test changed. The 8 tests in `health.test.js` try a real database, a missing one and one that hangs. They passed before, so they show that nothing is different.

## 3. Documents that were not true any more

ARCHITECTURE.md was written before the code. It still named things that we never built: a `Notification` table, a middleware for idempotency, adapters for email and SMS, and a minimum for the coverage. The README said "The tickets come next".

**Lesson:** a wrong document is worse than none, because people believe it. Compare it with the code at the end of each phase.

## 4. No shared demo password (R29.4)

A public password works for one day. Then somebody changes it, and nobody can log in. So the README shows how to make an own account in a minute.

## 5. Known limitations

SSLCommerz is built, but its real sandbox has never answered us. So R10.1 and R10.4 are **not** done. We write this into the README. An honest "this is not tested" is better than a green mark that is not true.

## 6. Tests

```powershell
cd backend
npx jest --runInBand tests/api/health.test.js
```

Result: 8 passed. Also ESLint and Prettier in all three parts, and the build of the website. The full test run happens on GitHub with the pull request (Sakib's choice).
