# Task 1: Backend skeleton with `GET /api/health`

**Date:** 2026-12-12 · **Branch:** `feature/backend-health-check` · **Requirements:** R28.1 (layers), R16.3 (API tests), R30.1 (tools); all "In Progress"

**One version only.** A beginner version and an industrial version would be almost the same here, so Sakib chose one clean version (CLAUDE.md section 4). There is no `beginner/` folder for this task.

## 1. What we built

A small web server with one URL. `GET /api/health` answers `{ "status": "ok" }`, which means "the API process is running". Hosting services and monitors call a URL like this to check that a server is alive. It does not check the database, because we have none yet.

## 2. Concepts from zero

| Concept | Simple meaning |
|---|---|
| **Node.js** | A program that runs JavaScript outside the browser. |
| **npm** | Node's package manager. It downloads code other people wrote and runs our scripts. |
| **`package.json`** | The project's identity card: name, scripts and needed packages. |
| **`package-lock.json`** | The exact version of every installed package. npm writes it; we never edit it, but we do commit it, so every computer gets the same versions. |
| **dependency** | Needed when the real server runs (Express). |
| **devDependency** | Needed only while developing (Jest, Supertest). Production can skip it. |
| **CommonJS** | Node's older module system: `require()` brings code in, `module.exports` gives code out. |
| **Express** | A framework that receives HTTP requests and chooses which function answers. |
| **Router** | A small group of URLs that can be attached to the app. |
| **`req` / `res`** | The request that came in / the response we send back. |
| **Status code** | A number giving the result: 200 = OK, 404 = not found. |
| **JSON** | A text format for data, for example `{"status":"ok"}`. |

## 3. Files

| File | Lines | Job |
|---|---|---|
| `.gitignore` | 1-16 | Tells Git what must never be committed (already committed on `dev`) |
| `backend/package.json` | 1-20 | Project settings, scripts, packages |
| `backend/package-lock.json` | generated | Exact package versions |
| `backend/.env.example` | 1-5 | Shows which settings exist |
| `backend/jest.config.js` | 1-13 | Test settings |
| `backend/src/app.js` | 1-19 | Builds the Express app |
| `backend/src/server.js` | 1-15 | Starts the app on a port |
| `backend/src/routes/health.routes.js` | 1-10 | Connects the URL to a function |
| `backend/src/controllers/health.controller.js` | 1-16 | Sends the answer |
| `backend/tests/api/health.test.js` | 1-52 | Four API tests |

## 4. Line by line

### `backend/package.json`

- **Line 4, `private: true`:** npm refuses to publish this project to the public package website by accident.
- **Line 6, `type: commonjs`:** `.js` files use `require`, not `import`.
- **Line 7, `main`:** the main file of the project.
- **Line 9, `start`:** `npm start` runs the server normally.
- **Line 10, `dev`:** `npm run dev` restarts the server whenever a file changes. `--watch` is built into Node, so we do not need the `nodemon` package.
- **Line 11, `test`:** `npm test` runs Jest.
- **Lines 13-15 and 16-19:** runtime packages and development packages. `^5.3.0` means "5.3.0 or newer, but below 6.0.0". The lock file fixes the exact version.

### `backend/.env.example`

- **Lines 1-2:** explain that real values go in `.env`, which is never committed.
- **Line 5:** the only setting so far.
- **Note:** nothing loads a `.env` file yet, so creating one has no effect today. To try another port, set it in PowerShell: `$env:PORT=4000; npm start`. Loading `.env` is a later decision.

### `backend/jest.config.js`

- **Line 1:** a JSDoc type, so the editor can suggest valid settings.
- **Line 4, `testEnvironment: 'node'`:** the tests run in plain Node, not a fake browser.
- **Line 8, `roots`:** the folders Jest may look at. `src` must be here. With only `tests`, Jest left `server.js` out of the coverage report and showed a false 100%.
- **Line 11, `collectCoverageFrom`:** measure every `.js` file in `src`.
- **Line 12, `coverageDirectory`:** where the report is saved. Git ignores this folder.

### `backend/src/controllers/health.controller.js`

- **Lines 1-11:** JSDoc. It describes the inputs and output, because we have no TypeScript. It also says why there is no service.
- **Line 12:** a function that receives `req` and `res` from Express.
- **Line 13:** `status(200)` sets the status code. `json(...)` turns the object into JSON text, sets the `Content-Type` header and sends the response.
- **Line 16:** exports the function inside an object, so more functions can be added later.
- **Called by:** Express, through the router. **Calls:** nothing of ours.

### `backend/src/routes/health.routes.js`

- **Lines 1-3:** load Express and the controller.
- **Line 6:** creates an empty router.
- **Line 8:** "for a GET request to `/health`, run `getHealth`". There are no `()` after `getHealth`: we hand the function to Express, and Express calls it when a request comes.
- **Line 10:** exports the router for `app.js`.

### `backend/src/app.js`

- **Lines 1-3:** load Express and our router.
- **Line 13:** creates the app.
- **Line 17:** attaches the router under `/api`. `/api` + `/health` = `/api/health`.
- **Line 19:** exports the app for `server.js` and for the tests.

### `backend/src/server.js`

- **Line 1:** loads the finished app.
- **Line 5:** reads the port. `Number()` turns text into a number. If `PORT` is missing, the result is `NaN`, and `|| 3000` uses 3000 instead.
- **Line 7:** starts listening. The function runs when listening has started **or failed**.
- **Lines 10-12:** if it failed, stop with a clear error. This is an Express 5 detail. Our first draft did not have this check. When the port was busy, it printed "Server is running" although it was not.
- **Line 14:** prints the address.

### Why are `app.js` and `server.js` separate?

Importing `app.js` only builds the app. Importing `server.js` also opens a port. Tests import `app.js`, so they never fight over port 3000 with a server you already have running.

### Why no service or repository?

The full path is Route -> Controller -> Service -> Repository -> Database. A service holds business rules and a repository talks to the database. Health has neither, so those files would be empty wrappers. They arrive with the first real feature.

## 5. The test file

**Location:** `backend/tests/api/health.test.js`. **Framework:** Jest runs the tests and checks results; Supertest sends real HTTP requests to the app. **Mocks:** none.

- **Line 1:** Supertest, named `request` by custom.
- **Line 3:** the app under test. Supertest starts it on a temporary free port.
- **Line 6, `describe`:** groups related tests.
- **Lines 7, 20, 31, 42, `it`:** one test each. `async`/`await` is needed because a request takes time.
- **Arrange-Act-Assert:** prepare the data, do one action, check the result.

| Test | Lines | Checks | Bug it would catch |
|---|---|---|---|
| 1 | 7-18 | 200 and exactly `{ status: 'ok' }` | Wrong status, renamed field, or extra leaked field |
| 2 | 20-29 | `Content-Type` is JSON | Someone sends plain text or HTML |
| 3 | 31-40 | `/health` gives 404 | The `/api` prefix is removed |
| 4 | 42-51 | POST gives 404 | `router.get` is changed to `router.all` |

Before `app.js` existed, we ran the tests and they failed with `Cannot find module '../../src/app'`. That was expected: a test that can fail is a test that checks something.

### Real results

| Command (inside `backend/`) | Result |
|---|---|
| `npm test` | 1 suite passed, 4 tests passed, 0 failed |
| `npx jest --detectOpenHandles` | 4 passed, no open handles reported |
| `npx jest --coverage` | 4 passed; 66.66% statements and lines, 50% functions, 0% branches |

**Coverage** is the share of code that ran during the tests. `app.js`, the route and the controller are at 100%. `server.js` is at 0%, because the tests do not start the real server. We checked it by hand (section 10). High coverage does not prove the code is correct: the port bug above existed while the report said 100%.

## 6. One request, step by step

Input: `GET http://localhost:3000/api/health`

1. `server.js` is listening on port 3000 and Node receives the request.
2. Express (`app.js` line 17) sees that the path starts with `/api` and passes `/health` to the router.
3. The router (`health.routes.js` line 8) matches GET + `/health` and calls `getHealth`.
4. The controller (`health.controller.js` line 13) sends status 200 and the JSON.

Output: `200 OK` with `{"status":"ok"}`

## 7. What happens on failure

| Situation | Result |
|---|---|
| Unknown URL or wrong method | Express's default 404 page (HTML). A JSON error format comes in a later task. |
| Port already in use | `Error: listen EADDRINUSE`, and the process exits with code 1 |
| `PORT` is not a number | Port 3000 is used |
| Server not running | `curl` says it cannot connect |

## 8. Alternatives

- **Everything in one file:** shorter, but harder to test and to grow.
- **Fastify or Node's own `http` module instead of Express:** Fastify is faster, and `http` needs no package, but Express is our agreed stack and has the most learning material.
- **`/health` without `/api`:** common too. Sakib chose `/api/health` so every backend URL has the same prefix.

## 9. Security and dependencies

- The repo is public (BR-49). `.gitignore` keeps `.env`, `.claude/` and the raw notes out of Git.
- The answer has no version, uptime or environment details.
- Express adds an `X-Powered-By: Express` header by default. It tells visitors which framework we use. Removing it is a small job for the security work later.

| Package | Version | Type | Why |
|---|---|---|---|
| `express` | 5.3.0 | dependency | Web server and routing |
| `jest` | 30.5.2 | devDependency | Test runner and coverage |
| `supertest` | 7.3.2 | devDependency | HTTP requests in tests |

**Known warning:** on 2026-12-12 `npm audit` reports 18 moderate warnings. All of them come from packages inside Jest (`glob` and `minimatch`). `npm audit --omit=dev` finds 0, so the production packages are clean. Do **not** run `npm audit fix --force`: it would change Jest to 30.4.2. We can decide that separately.

## 10. Check it yourself

In the first terminal, start the server:

```powershell
cd E:\eTrainTicket\eTrainTicket\backend
npm start
```

Expected: `Server is running at http://localhost:3000`

In a second terminal, send a request:

```powershell
curl.exe http://localhost:3000/api/health
```

Expected: `{"status":"ok"}`

Press `Ctrl+C` in the first terminal to stop the server.
