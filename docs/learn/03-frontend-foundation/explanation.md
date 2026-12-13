# Task 3: Frontend foundation

**Date:** 2026-12-13 · **Branch:** `feature/frontend-foundation` · **Requirements:** R30.1 (React, Tailwind), R16 (test setup), R28.5 (lint and build); all "In Progress"

## 1. What we built

A React website with a home page that asks the backend "are you running?" and shows **Backend: online** or **Backend: offline**. Unknown URLs show "Page not found". The check runs once, when the page opens; refresh the page to check again.

We also added `.gitattributes`, so Windows line endings no longer cause false format warnings.

## 2. Concepts from zero

| Concept | Simple meaning |
|---|---|
| **React** | A library for building pages from small reusable pieces. |
| **Component** | A function that returns what should be on the screen. Its name starts with a capital letter. |
| **JSX** | HTML-like code inside JavaScript. Browsers cannot read it, so a tool translates it. |
| **State (`useState`)** | A value React remembers. When it changes, React draws the component again. |
| **Effect (`useEffect`)** | Code that runs after the component appears, for example a request. |
| **Hook** | A function starting with `use` that gives a component extra abilities. We can write our own. |
| **Vite** | Runs the site while developing and builds the final files. |
| **Tailwind CSS** | Styling with small class names: `mt-2` = a little space above, `font-bold` = bold. |
| **React Router** | Chooses which page to show for each URL, without reloading the site. |
| **Proxy** | A middleman that passes requests on to another server. |

**Why `import` here but `require` in the backend?** They are two module systems. React and Vite tools are built around the newer one (ES modules: `import`/`export`). Our backend uses CommonJS (`require`), as CLAUDE.md decides. `"type": "module"` in `frontend/package.json` line 6 tells Node which one this folder uses.

## 3. Files

| File | Lines | Job |
|---|---|---|
| `.gitattributes` | 1-7 | Line-ending rules for Git |
| `.gitignore` | 12-13 | Also ignore `dist/`, the built site |
| `frontend/package.json` | 1-42 | Scripts and packages (the lock file is generated) |
| `frontend/index.html` | 1-13 | The only HTML page; React fills `<div id="root">` |
| `frontend/vite.config.js` | 1-13 | Vite plugins and the proxy |
| `frontend/jest.config.js` | 1-22 | Test settings |
| `frontend/tests/setup.js` | 1-9 | Runs before every test file |
| `frontend/eslint.config.js` | 1-29 | Lint rules |
| `frontend/.prettierrc.json`, `.prettierignore` | 1-3, 1-5 | Same style as the backend |
| `frontend/src/main.jsx` | 1-12 | Starts React |
| `frontend/src/App.jsx` | 1-17 | Root component with the router |
| `frontend/src/index.css` | 1 | Loads Tailwind |
| `frontend/src/routes/AppRoutes.jsx` | 1-18 | Which URL shows which page |
| `frontend/src/components/Layout.jsx` | 1-24 | Shared header and footer |
| `frontend/src/api/apiClient.js` | 1-37 | Sends every backend request |
| `frontend/src/api/health.api.js` | 1-11 | The health request |
| `frontend/src/hooks/useBackendHealth.js` | 1-36 | Loading / online / offline logic |
| `frontend/src/features/home/BackendStatus.jsx` | 1-19 | Draws the status |
| `frontend/src/features/home/HomePage.jsx` | 1-12 | Home page |
| `frontend/src/features/notFound/NotFoundPage.jsx` | 1-14 | "Page not found" |

Test files are in section 7.

## 4. Beginner vs industrial

Study copy: [beginner/HomePage.beginner.jsx](beginner/HomePage.beginner.jsx). It does everything in one component and passed the same page tests.

To see both side by side in VS Code: right-click one file, "Select for Compare", then right-click the other, "Compare with Selected".

| Job | Beginner lines | Industrial lines | What gets better |
|---|---|---|---|
| Send the request | 13 | `apiClient.js` 27, `health.api.js` 9-11 | `/api` is written in one place |
| Check the status code | 15-18 | `apiClient.js` 29-34 | No future request can forget this check |
| Read the JSON | 20 | `apiClient.js` 36 | Same |
| Decide online or offline | 22-29 | `useBackendHealth.js` 16-27 | The logic can be reused and tested without a page |
| Leave the page during a request | not handled | `useBackendHealth.js` 14, 23, 32 | The unneeded request is cancelled |
| Choose the text | 35-41 | `BackendStatus.jsx` 4-8 | A table instead of `if` blocks, plus colours |
| Draw the page | 43-51 | `HomePage.jsx` 4-12, `BackendStatus.jsx` 14-18 | The home page knows nothing about requests |

**Is this split worth it?** For one request, the beginner version is fine. We split now because every later feature (search, seats, tickets) sends requests and will use the same `apiClient.js`. The principle is **single responsibility**: each file has one job. The cost is more files to open.

## 5. The industrial code

### `apiClient.js`

- **Lines 2-12, `ApiError`:** our own error type. `extends Error` means it behaves like a normal error, and line 10 adds the status code. Later code can react differently to 401 and 404.
- **Line 27:** sends the request. `options` passes extra settings such as `signal`.
- **Lines 29-34:** `fetch` only fails when it cannot get an answer at all. A 500 answer counts as "success" for `fetch`, so we must check `response.ok` (true for 200-299) ourselves.
- **Line 36:** turns JSON text into an object.

### `health.api.js`

- **Lines 9-11:** one named function per backend URL. Components never write URLs themselves.

### `useBackendHealth.js`

- **Line 11:** the status starts as `'loading'`.
- **Line 13:** the effect runs after the component appears. The `[]` on line 33 means "only once".
- **Line 14:** an `AbortController` is a cancel button for a request.
- **Line 16:** a separate `async` function, because the effect itself is not allowed to be `async`.
- **Line 18:** sends the request and connects the cancel button.
- **Line 19:** online only when the answer really is `{ status: 'ok' }`.
- **Lines 20-26:** any error means offline, except when we cancelled the request ourselves.
- **Line 29:** starts the check.
- **Line 32:** the **cleanup function**. React calls it when the component leaves the page.
- **Line 35:** gives the status to the component.

### `BackendStatus.jsx` and `HomePage.jsx`

- **Lines 4-8:** one row per status. A new status needs one new row.
- **Line 12:** picks the row for the current status.
- **Line 15:** `role="status"` tells screen readers to announce the change.
- **`HomePage.jsx` line 9:** places the status on the page.

### Router files

- **`main.jsx` lines 8-12:** finds `<div id="root">` and starts React in it. `StrictMode` runs effects twice while developing, to reveal missing cleanup. So you see two health requests in development; the built site sends one.
- **`App.jsx` lines 13-15:** `BrowserRouter` connects the app to the browser's address bar.
- **`AppRoutes.jsx` line 11:** a route with no path, only a layout. The pages inside it share the header and footer.
- **Line 12:** `index` means the page at `/`. **Line 14:** `*` catches every other URL.
- **`Layout.jsx` line 16:** `<Outlet />` is the hole where the current page appears. `<Link>` changes the page without a reload.

## 6. The settings

### `.gitattributes`

- **Line 4, `* text=auto eol=lf`:** Git detects text files itself and writes them with LF.
- **Line 7, `*.png binary`:** never change images.
- `README.md` is saved as UTF-16, so Git treats it as binary and leaves it alone. Saving it as UTF-8 is planned for the docs task.

We proved it with two temporary copies of the repo, both with the Windows setting on:

| Fresh copy | Text files with CRLF | Format check |
|---|---|---|
| Without the rule | 25 of 25 | Failed, 10 files |
| With the rule | 0 of 25 | Passed |

### `vite.config.js`

- **Line 6:** plugins for React and Tailwind.
- **Line 11, proxy:** the browser asks `localhost:5173/api/health`, and Vite passes it to `localhost:3000`. Browsers normally block a page from reading answers from a different address unless that server allows it (this permission is called **CORS**). With the proxy the browser sees only one address.
- The proxy works only with `npm run dev`. On the real site, a Vercel rewrite will do the same job (AD-11).

### `jest.config.js` and `tests/setup.js`

- **Lines 2-9:** Jest cannot read JSX or `import`, so **Babel** translates them. Babel is used only for tests; Vite builds the real site.
- **Line 14:** `jsdom` is a simulated browser inside Node.
- **Line 16:** the setup file adds `toBeInTheDocument()` and lends `TextEncoder` to jsdom.
- **Line 17:** send `.js` and `.jsx` files through Babel.

### `eslint.config.js`

Like the backend, with three differences: hook rules (line 12), JSX support (line 19) and browser globals instead of Node globals (line 21).

## 7. Tests

**Tools:** Jest runs them. **React Testing Library** renders a component and finds things the way a user does: by text and role, not by class name. **Mock:** a fake `fetch`, so no backend is needed.

| File | Tests | What they check |
|---|---|---|
| `src/features/home/HomePage.test.jsx` | 4 | checking then online; offline on a network error, on 500, and on a strange answer |
| `src/routes/AppRoutes.test.jsx` | 2 | `/` shows the home page; an unknown URL shows "Page not found" |
| `src/api/apiClient.test.js` | 3 | success, error status, network error |
| `src/hooks/useBackendHealth.test.jsx` | 2 | the request is cancelled; cancelling is not shown as "offline" |

- `beforeEach` installs the fake `fetch`; `afterEach` puts the real one back, so tests cannot affect each other.
- `getBy...` looks now. `findBy...` waits until the text appears, which we need after a request.
- `MemoryRouter` lets a test start at any URL without a real address bar.

**Do the tests catch bugs?** We broke the code on purpose four times. Every time, the right test failed. Then we restored the code.

| We broke | Tests that failed |
|---|---|
| The check for our own cancel | 1 |
| The cancel itself | 2 |
| The status code check | 2 |
| The "not found" route | 1 |

### Real results

| Command | Result |
|---|---|
| `npm test` (frontend) | 4 files, 11 passed, 0 failed |
| `npx jest --coverage` | 93.1% statements, 100% branches |
| `npm run lint`, `npm run format:check` | No problems |
| `npm run build` | Built |
| Backend `npm test`, lint, format check | 4 passed, no problems |

`main.jsx` and `App.jsx` show 0% coverage, because the tests start from `AppRoutes`. We checked them in a real browser:

| Situation | Page shows |
|---|---|
| Backend running | Backend: online |
| Backend stopped (the proxy answers 502) | Backend: offline |
| `/does-not-exist` | Page not found |

## 8. One visit, step by step

1. The browser opens `/` and loads `index.html`, which loads `main.jsx`.
2. React Router sees `/` and shows `Layout` with `HomePage` inside.
3. `BackendStatus` calls `useBackendHealth`. The status is `loading`, so you see "Backend: checking...".
4. The effect runs: `getHealth` -> `apiRequest` -> `fetch('/api/health')`.
5. Vite passes the request to Express, which answers `{"status":"ok"}`.
6. The hook sets `online`. React draws the component again: "Backend: online".

## 9. Packages

**In the app:** `react` 19.3.1, `react-dom` 19.3.1, `react-router` 7.18.7

**Development only:**

| Package | Version | Why |
|---|---|---|
| `vite`, `@vitejs/plugin-react` | 8.4.2, 6.3.1 | Development server and build |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.5, 4.3.5 | Styling |
| `jest`, `jest-environment-jsdom`, `babel-jest` | 30.5.2 (all) | Tests |
| `@babel/core`, `@babel/preset-env`, `@babel/preset-react` | 7.29.19, 7.29.17, 7.29.17 | Translate code for Jest |
| `@testing-library/react`, `/dom`, `/jest-dom` | 16.3.3, 10.4.2, 8.0.0 | Render and check components |
| `eslint`, `@eslint/js`, `globals`, `prettier` | 10.17.0, 10.0.1, 17.15.0, 3.10.2 | Same as the backend |
| `eslint-plugin-react-hooks` | 7.1.1 | Hook rules |

**Two packages are not the newest major version, on purpose:**

- **`react-router` 7, not 8:** version 8 is published only as ES modules and uses `import.meta.hot`, which Babel cannot translate for Jest. Version 7 also ships in a format Jest reads directly.
- **Babel 7, not 8:** Babel 8 ran, but some helper packages inside Jest officially accept only Babel 7. With Babel 7, `npm ls` reports no conflicts.

**Known warning:** `npm audit` reports 18 moderate warnings, the same number as in the backend. `npm audit --omit=dev` finds 0, so the packages in the app are clean.

## 10. Alternatives

- **Vitest instead of Jest + Babel:** it shares Vite's settings, so it needs less setup. Sakib chose Jest + Babel, so both parts of the project use the same test tool.
- **The `cors` package instead of a proxy:** works, but the login cookie later needs one shared address anyway (AD-11).
- **TanStack Query instead of our own hook:** gives caching and retries. Our hook is enough for now.

## 11. Security notes

- Everything in the frontend is public: any visitor can read it. Never put secrets here.
- React shows text as text, so data from the backend cannot become running code.
- Hiding a page in the frontend is not protection. The backend must check every request.

## 12. Check it yourself

First terminal:

```powershell
cd E:\eTrainTicket\eTrainTicket\backend
npm start
```

Second terminal:

```powershell
cd E:\eTrainTicket\eTrainTicket\frontend
npm run dev
```

Open `http://localhost:5173`. You should see "Backend: online". Press `Ctrl+C` in the first terminal and refresh the page: "Backend: offline". Then try `http://localhost:5173/abc`.
