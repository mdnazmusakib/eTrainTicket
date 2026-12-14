# Task 4: Browser tests and CI

**Date:** 2026-12-14 · **Branch:** `feature/p0-ci-and-docs` · **Requirements:** R28.5 (CI), R16.6 (browser tests, sample only), R29.2 to R29.4 (repository); all "In Progress"

**One version only.** Tests and CI files get one version (CLAUDE.md section 4).

This task finishes phase P0. It also adds a real `README.md` (now saved as UTF-8) and updates the Git rules in `CLAUDE.md`.

## 1. Concepts from zero

| Concept | Simple meaning |
|---|---|
| **End-to-end (e2e) test** | A test that uses the finished site in a real browser, like a person does. |
| **Playwright** | The tool that controls the browser for such tests. |
| **CI (continuous integration)** | A computer checks every change automatically. |
| **CD (continuous delivery or deployment)** | A computer publishes the site after the checks pass. We add this in P9. |
| **GitHub Actions** | GitHub's service that runs CI. |
| **Workflow** | One file in `.github/workflows/` that says what to run and when. |
| **Job** | A group of steps on one fresh computer. Jobs run at the same time unless we say otherwise. |
| **Step** | One command (`run`) or one ready-made action (`uses`). |
| **Runner** | The temporary computer GitHub gives to a job. It is deleted afterwards. |
| **Artifact** | A file saved from a run, so you can download it. |

**Why do we need CI if the checks pass on my PC?** Your PC has extra things: old packages, files you forgot to commit, its own settings. CI starts from zero with only what is in Git. If it passes there, it works for everyone.

## 2. Three kinds of tests in this project

| | Component and API tests | Browser tests |
|---|---|---|
| Tool | Jest | Playwright |
| Backend | Faked in frontend tests | Real |
| Speed | Fast | Slow |
| Finds | Mistakes inside one part | Parts that do not fit together |

Example: if the backend renamed `/api/health`, all 11 frontend tests would still pass, because their `fetch` is fake. The browser test would fail. We tried exactly this, and it did.

## 3. Files

| File | Lines | Job |
|---|---|---|
| `.github/workflows/ci.yml` | 1-166 | The CI workflow |
| `e2e/playwright.config.js` | 1-44 | Browser test settings |
| `e2e/tests/home.spec.js` | 1-29 | Two sample tests |
| `e2e/package.json` | 1-21 | Scripts and packages (the lock file is generated) |
| `e2e/eslint.config.js`, `.prettierrc.json`, `.prettierignore` | 1-18, 1-3, 1-5 | Same checks as the backend |
| `.gitignore` | 15-17 | Ignore Playwright reports |

## 4. `ci.yml`, line by line

### When it runs (lines 1-18)

- **Line 2:** the name shown on GitHub.
- **Lines 4-9:** the **triggers**: every push, and every pull request into `dev` or `main`.
- **Lines 12-13:** the workflow may only read the repo. If a package were ever malicious, it could not change our code.
- **Lines 16-18:** if you push again quickly, the older run on that branch stops.

### The backend job (lines 21-62)

- **Line 22:** the name of the check you see on a pull request.
- **Line 23:** use a fresh Linux computer.
- **Line 24:** stop after 10 minutes, so a stuck test cannot run for hours.
- **Lines 25-27:** run every command inside `backend/`.
- **Lines 29-30, `checkout`:** copy our code to the runner. A new runner is empty.
- **Lines 32-37, `setup-node`:** install Node 26, the same major version as on your PC. `cache: npm` keeps downloaded packages between runs. The cache is renewed when the lock file changes.
- **Lines 40-41, `npm ci`:** delete `node_modules` and install exactly what the lock file says. `npm install` may choose newer versions, so two runs could differ.
- **Lines 43-47:** lint and format check. They only report; CI never changes code.
- **Lines 49-50:** tests. Everything after `--` goes to Jest, so this runs `jest --coverage`.
- **Lines 53-54:** `npm audit` compares our packages with a list of known problems. `--audit-level=high` fails only for high or critical ones. Our 18 moderate warnings come from Jest and are not in the running app.
- **Lines 56-62, `upload-artifact`:** save the coverage report for 7 days.

A step runs only if all steps before it passed. The first failure turns the job red.

### The frontend job (lines 64-106)

The same as the backend, plus **lines 94-95**: build the site. This finds mistakes that tests miss, such as a wrong import in `main.jsx`.

### The browser test job (lines 108-166)

- **Line 112:** run only for pull requests.
- **Line 114, `needs`:** wait for both other jobs. There is no reason to start a browser if the basic tests fail.
- **Lines 129-132:** three lock files, because three folders are installed.
- **Lines 135-144:** install all three. Line 137 and line 141 change the folder for one step.
- **Lines 153-154:** download Chromium and the Linux libraries it needs.
- **Lines 156-157:** run the tests. Playwright starts the backend and frontend itself.
- **Lines 160-166:** `if: failure()` means "only when something failed". Then we save the report.

**Why only on pull requests?** Browser tests are the slowest part. While you work, quick answers matter. Before code reaches `dev` or `main`, certainty matters.

**Why do two runs appear on a pull request?** One is for the push and one for the pull request. The pull request run tests your branch *already merged* with `dev`, so it can find a conflict the push run cannot.

## 5. `playwright.config.js`

- **Line 4:** GitHub sets `CI=true`, so the same file can behave slightly differently there.
- **Line 10:** `test.only` runs a single test. Useful while working, dangerous if forgotten.
- **Line 14:** one more try in CI. A test that fails and then passes is marked "flaky", so it stays visible.
- **Line 17:** print a list and write an HTML report. Open it with `npx playwright show-report`.
- **Lines 19-24:** the start address, and a recording (**trace**) of the second try.
- **Line 26:** test in Chromium with a desktop window. Other browsers can be added later.
- **Lines 29-43, `webServer`:** start both apps, wait until each address answers, run the tests, stop them.
- **Lines 35 and 41:** on your PC, use servers that are already running.

**Watch out for old servers.** This happened during this task: a `npm run dev` from the day before was still running on port 5173, without its proxy. Playwright reused it, and the test showed "offline" although the code was right. If a browser test fails strangely, close your old terminals and try again.

## 6. `home.spec.js`

- **Test 1 (lines 5-11):** open `/` and expect "Backend: online". It proves that browser, frontend, proxy and backend work together.
- **Test 2 (lines 13-28):** open an unknown URL, see "Page not found", click the link, arrive at home.
- **`page`** is a fresh browser tab for each test.
- **`getByRole`** finds things by meaning, as in the React tests.
- **`await expect(...)`** tries again for up to 5 seconds. So we never write "wait 3 seconds" ourselves.

R16.6 asks for the full flow from register to cancel. These two tests only prepare the ground.

## 7. Real results

All CI commands were run in a clean copy of the project on this PC:

| Part | `npm ci` | Lint | Format | Tests | Build | Audit (high) |
|---|---|---|---|---|---|---|
| backend | ok | ok | ok | 4 passed | - | ok |
| frontend | ok | ok | ok | 11 passed | ok | ok |
| e2e | ok | ok | ok | 2 passed | - | not a CI step |

Because port 5173 was busy, the browser tests in this check used another port. Nothing else was different.

**Not proven yet:** the workflow itself. Only GitHub can run it, after the push. R28.5 can become "Done" only after a green run there and Sakib's confirmation.

## 8. When CI is red

1. Open the pull request and click **Details** next to the red check.
2. Open the step with the red cross. Read the **first** error; later ones are often only results of it.
3. Run the same command on your PC, in the same folder.
4. Fix it, commit and push. CI starts again by itself.

| Red step | Usual reason |
|---|---|
| Install packages | `package.json` and the lock file do not match. Run `npm install` and commit the lock file. |
| Check formatting | Run `npm run format`. |
| Passes on your PC, fails in CI | A file is not committed, or upper and lower case differ in a file name. Linux treats `App.jsx` and `app.jsx` as two files. |
| Browser tests | Download `playwright-report` from the run's summary page. |

**If the push itself is refused** with a message about the `workflow` scope: your Git login uses a personal access token without permission to change workflow files. Add the `workflow` scope to the token on GitHub.

## 9. Branch protection (do this after the first green run)

This makes GitHub enforce our Git rules. Names on the page may differ slightly.

1. On GitHub, open the repo, then **Settings** -> **Rules** -> **Rulesets** -> **New ruleset** -> **New branch ruleset**.
2. Name it `protect dev and main` and set **Enforcement status** to **Active**.
3. Under **Target branches**, add `dev` and `main` by name.
4. Turn on **Require a pull request before merging**. Keep the required approvals at **0**: you cannot approve your own pull request.
5. Turn on **Require status checks to pass** and add `Backend`, `Frontend` and `Browser tests`.
6. Keep **Block force pushes** on, then save.

## 10. Packages and actions

| Name | Version | Why |
|---|---|---|
| `@playwright/test` | 1.66.0 | Browser tests |
| `eslint`, `@eslint/js`, `globals`, `prettier` | 10.17.0, 10.0.1, 17.15.0, 3.10.2 | Same checks for the test code |
| `actions/checkout` | v7 | Official GitHub action: get the code |
| `actions/setup-node` | v7 | Official GitHub action: install Node |
| `actions/upload-artifact` | v7 | Official GitHub action: save files |

Each Playwright version needs one exact browser build. Your PC had Chromium build 1255, but version 1.66.0 needs 1259, so it was downloaded. The old build was kept.

## 11. Alternatives

- **Cypress instead of Playwright:** also popular. Playwright is our agreed tool and can test several browsers.
- **One job for everything:** shorter file, but slower, and you see less clearly what failed.
- **Browser tests on every push:** safer, but every push would take longer.

## 12. Security notes

- The workflow uses no secrets. Later ones go into GitHub Secrets, never into this file.
- We use only GitHub's own actions. An action from a stranger runs their code on our runner.

## 13. Check it yourself

First close other terminals that run the backend or frontend. Then:

```powershell
cd E:\eTrainTicket\eTrainTicket\e2e
npm test
```

Expected: `2 passed`. To watch the browser work, run `npx playwright test --headed`.
