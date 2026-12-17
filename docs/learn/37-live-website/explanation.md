# Task 37: the live website and automatic deployment (P9 part 4)

Date: 2026-12-17. Requirements: R28.6, R29.2, R15.2, R10.1, R10.4. Steps for you: [docs/setup/deployment.md](../../setup/deployment.md).

## 1. The idea

**CD** (continuous deployment) means: when good code reaches `main`, a machine puts it online, always in the same way. A person forgets a step sometimes, a machine does not.

Example: you merge `dev` into `main`.

1. **CI** tests `main`. Red? Then nothing more happens.
2. **Deploy** starts. It updates the online tables.
3. It calls the secret address of Render with the ID of the tested commit, and waits until this version answers.
4. It calls the secret address of Vercel, and waits again.
5. It looks at the live website like a visitor. Something wrong? The run is red, and GitHub sends you an email.

**One version of the code, no beginner copy:** these are settings, CI files and small commands. A beginner version would be almost the same.

## 2. `frontend/vercel.json`: the rules of Vercel

Vercel reads the list `routes` from top to bottom. `"continue": true` means "do this, and look further".

| Rule | What it does | Why |
|---|---|---|
| `/api/(.*)` | passes the request on to Render, and sets the header `x-origin-secret` | Render believes the visitor address only with this secret (AD-96). `set` replaces what a visitor has written there. The value is only in the settings of Vercel: in the file is only its name |
| `/(.*)` with headers | adds the security headers, see below | they count for every page |
| `/assets/(.*)` | "keep this file for a year" | the name changes when the content changes |
| `"handle": "filesystem"` | if this file exists, send it | |
| `/assets/(.*)` again | 404 | without it, an old open tab gets a page in place of a script |
| `/(.*)` to `/index.html` | all other addresses get the app | `/login` is no file: React Router draws it |

`"deploymentEnabled": false`: Vercel starts nothing alone. Only our workflow does.

**The headers**

- **CSP** (Content Security Policy): a list of what the browser may load. `script-src 'self'` means only our own files. If an attacker brings a `<script>` into a page, the browser does not run it. `connect-src` allows our server and the live line, nothing else, so stolen data cannot go to another address.
- `X-Frame-Options: DENY`: no other website can show our page inside its own page and steal clicks.
- `X-Robots-Tag: noindex` and `public/robots.txt`: search engines stay away (Sakib's choice). Nobody shall think that this is the real railway.
- `Strict-Transport-Security`: the browser uses only `https`.

## 3. `.github/workflows/deploy.yml`

| Lines | What | Why |
|---|---|---|
| `on: workflow_run` | starts when the workflow "CI" is complete on `main` | a push would start it at the same time as the tests |
| `if:` | CI is green, it was a push, in our repo, and the website exists | a stranger can call their branch "main" too, and open a pull request |
| `concurrency` | never two at once | two could change the tables at the same time |
| `environment: production` | here are the secrets | GitHub gives them only to `main` |
| `permissions: contents: read` | the job can only read | a bad package could not change our repo |
| `uses: ...@3d3c42e...` | an action with its exact number | the owner of an action can move the name `v7` to other code, but not this number |
| `env` inside **one step** | only this step sees the secret | `npm ci` runs code of other people |
| tables, server, website | this order | a page may need a new API, and the API may need a new table |

**The old plan was different:** Render should change the tables itself. But then the address of the owner would be on the server, and the two users of part 3 would be useless.

## 4. The commands

- `prisma/online/migrate.js` (`npm run online:migrate`): only tables and rights. It needs one setting, the address of the owner. `online:setup` needs more (the admin, the password of the app), and GitHub must not know that. Both use the same functions in `owner.js`.
- `live/waitForVersion.js`: asks every 10 seconds "which version are you?", for at most 20 minutes. The server answers with the header `X-Commit` at `/api/health/ready`, the website with `<meta name="commit">`. Without this, the job would look at the old version and say "all good".
- `live/checkLive.js` (`npm run live:check`): 13 checks of the live website. It changes nothing. With `--limits`, it also sends many empty logins, each with another invented address (R15.2). That is an attack, so use it only for our own website.

## 5. Tests

| File | What it looks at |
|---|---|
| `tests/api/live.test.js` | the whole way: visitor, the **real** `vercel.json`, our real server. `helpers/fakeVercel.js` is a small copy of Vercel. Also two broken websites: different secrets, and no server name |
| `tests/unit/deployment.test.js` | the workflow: never for pull requests, only fixed actions, no secret in a command, the right order, the same Node everywhere |
| `tests/api/health.test.js` | one new test: the version in the answer |
| CI, step "Try the commands for the online database" | now also `online:migrate` |

**Tried by hand:** the built website in Chromium, with the headers of `vercel.json`. All pages work, our script from outside was blocked, and `fetch` to another website too. `vercel.json` was checked against the official schema of Vercel. `online:migrate` ran on a small test server.

**5 planted bugs, all found:** the secret not sent, an old file gets a page, deployment for pull requests, deployment with a red test, the server does not tell its version.

**What no test on a PC can show:** the real Vercel, the real Render and the real payment. We try that together (guide, step 11).

## 6. Good to know

- The free server starts slowly after a sleep. UptimeRobot keeps it awake.
- The count of logins for an attacker who goes directly to Render uses the address of Render's own doors. If there are some of them, the attacker gets some times 20 logins a minute. The second limit, 10 wrong logins for one phone number, does not care about addresses.
- Vercel builds the newest commit of `main`, not a fixed one. So do not merge two pull requests into `main` at the same time.

## 7. Packages

None added, none removed.
