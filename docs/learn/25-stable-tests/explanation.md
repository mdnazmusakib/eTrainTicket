# Tests that give the same result every time

A test that is sometimes green and sometimes red is called a **flaky test**. It is dangerous: people stop believing the red color, and then a real bug gets through.

There is only one clean version here, because these are tests and settings.

## What was wrong

| Problem | Cause | Fix |
|---|---|---|
| 29 tests of the booking page failed together | The first test needed 4.0 to 4.5 seconds, and Jest allows 5. On a busy PC it was stopped in the middle. React still worked on it, so the other 28 tests of the file could not show a page | `frontend/tests/clock.js` and `testTimeout` in `frontend/jest.config.js` |
| A registration or login in the browser tests took longer than 5 seconds | bcrypt is slow on purpose: about 0.5 seconds normally, 1.5 seconds on a busy PC, and a registration with login needs it twice. Pages, server and browser share the 4 GB of memory | `expect.timeout` and `timeout` in `e2e/playwright.config.js` |
| Login tests failed in another order | One test left a refresh request open. Only one refresh can run at a time, so the next tests waited for it | The test now ends its request (`auth.test.jsx`) |
| One search test would fail from 21 December 2026 | It searched for a fixed day, with the real clock | The test has a fixed clock (`feedback.test.jsx`) |

## Why the first test was so slow

The page has a countdown with 4 timers in a second. The test moves a fake clock by 61 seconds, so about 244 timers run. `advanceTimersByTimeAsync` waits for a real timer after each fake one. On Windows, a real timer needs about 16 ms: 244 x 16 ms = 4 seconds.

`wait()` in `frontend/tests/clock.js` runs all timers directly, and `act` then lets React finish. The test checks the same things, and the waiting is gone.

## Is a longer limit not cheating?

No. The limit is only there for a test that hangs. All checks are the same, and a test that waits for something that never comes is still red, only later. A test is also finished as soon as the page is ready, so a green run does not get slower.

Cheating would be: deleting a check, skipping a test, or repeating it until it is green.

## Why not a faster bcrypt in the tests?

It would be quicker. But then the tests would not check the same password protection that real users get (AD-65).

## How to check it yourself

```bash
cd frontend
npx jest --randomize
```

Jest shows the seed, a number for this order. With `--seed=<number>` you get the same order again.
