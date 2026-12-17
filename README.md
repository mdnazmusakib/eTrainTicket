# eTrainTicket

[![CI](https://github.com/mdnazmusakib/eTrainTicket/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/mdnazmusakib/eTrainTicket/actions/workflows/ci.yml)

A train e-ticketing website for Bangladesh, built step by step as a full-stack learning project.

> **Educational simulation. This is not an official Bangladesh Railway service.** You cannot buy real tickets here. Use only fictional passenger data and sandbox payment details.

## Status

You can create an account, verify the email, log in, and change your profile. The admin can give roles. Everyone can read the timetables. With a login, you can search trains by route, date and class, and see fares and free seats. You can choose seats on a live seat map, hold them for 8 minutes, and pay with the sandbox of SSLCommerz or shurjoPay (no real money). The tickets come next: see the [roadmap](docs/IMPLEMENTATION_ROADMAP.md).

|                      |                    |
| -------------------- | ------------------ |
| Live website and API | Coming in phase P9 |
| Demo accounts        | Coming in phase P9 |

## Tech stack

|              | In use now                                                        | Planned                      |
| ------------ | ----------------------------------------------------------------- | ---------------------------- |
| Backend      | Node.js, Express, Prisma, PostgreSQL, Redis, Zod, JWT, bcrypt, node-cron, Socket.IO | Supabase (hosted PostgreSQL) |
| Frontend     | React, Vite, Tailwind CSS, React Router                           |                              |
| Tests        | Jest, Supertest, React Testing Library, Playwright, k6            | none                         |
| Code quality | ESLint, Prettier, GitHub Actions                                  | Automatic deployment         |

Everything is written in JavaScript.

## Folders

| Folder               | What is inside                                      |
| -------------------- | --------------------------------------------------- |
| `backend/`           | Express API                                         |
| `frontend/`          | React website                                       |
| `e2e/`               | Browser tests that use the website and API together |
| `data/`              | Station and train data                              |
| `docs/`              | Requirements, rules, architecture, learning notes   |
| `.github/workflows/` | Automatic checks (CI)                               |

## Setup

You need [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 26 and [PostgreSQL](https://www.postgresql.org/) 16.

```bash
git clone https://github.com/mdnazmusakib/eTrainTicket.git
cd eTrainTicket
```

Install the packages of each part:

```bash
npm ci --prefix backend
npm ci --prefix frontend
npm ci --prefix e2e
```

Download the test browser (only needed for the browser tests):

```bash
cd e2e
npx playwright install chromium
```

Set up the database:

1. In PostgreSQL, create a user that may create databases, and two databases it owns: `etrain_dev` and `etrain_test`.
2. Copy `backend/.env.example` to `backend/.env` and put your own password in both addresses. Git ignores `.env`.
3. In the same file, fill in `JWT_SECRET` and `ADMIN_PASSWORD`. `.env.example` explains both. Also add the address of Redis (Upstash), which is free. You need no mail server: the app never sends real emails, and shows them on its page "Emails". The server does not start without these settings, but it works when Redis or the mail server does not answer.
4. Create the tables, load the stations, trains and the admin, and create the trips for the next days:

```bash
cd backend
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:trips
```

5. Optional: add the test payment companies, [SSLCommerz and shurjoPay](docs/setup/payment-sandboxes.md). Without them, you pay on our own test page.

Trips are created for today and the next 11 days. After that, the server adds new days itself, when it starts and every night.

## Run

Use two terminals, both starting in the project folder.

Terminal 1, the backend:

```bash
cd backend
npm start
```

Terminal 2, the frontend:

```bash
cd frontend
npm run dev
```

Open <http://localhost:5173>. The page should show "Backend: online".

## Test

Run these inside `backend/`, `frontend/` or `e2e/`:

| Command                | What it does                  |
| ---------------------- | ----------------------------- |
| `npm test`             | Runs the tests of that folder |
| `npm run lint`         | Looks for likely mistakes     |
| `npm run format:check` | Checks the code layout        |
| `npm run format`       | Fixes the code layout         |

In `backend/`, `npm run test:redis` runs the Redis tests with the Redis address from your `.env`.

In `backend/`, `npm run test:load` runs the load test (about 5 minutes). It needs [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) in `D:\tools\k6`, in the path, or at the address in `K6_PATH`. It also **empties the tables of `etrain_test`**, so never run it together with other tests.

In `backend/`, `npm test` also needs the `etrain_test` database and **empties its tables**. `npm run test:unit` needs no database. `npm run test:redis` runs the rate limit tests on the Redis in `.env`; it deletes only its own keys.

The browser tests in `e2e/` start their own backend and frontend on the ports 3100 and 5174. They use the `etrain_test` database too, so do not run them together with the backend tests.

## Documents

- [Requirements and their status](docs/REQUIREMENTS_TRACE.md)
- [Business rules](docs/BUSINESS_RULES.md)
- [Architecture](docs/ARCHITECTURE.md) and [diagrams](docs/ARCHITECTURE_DIAGRAMS.md)
- [Payment sandboxes: setup guide](docs/setup/payment-sandboxes.md)
- [Online database and backups: setup guide](docs/setup/online-database.md)
- [PostgreSQL update on Windows](docs/setup/postgresql-update.md)
- [Learning log](docs/LEARNING_LOG.md)
