# eTrainTicket

[![CI](https://github.com/mdnazmusakib/eTrainTicket/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/mdnazmusakib/eTrainTicket/actions/workflows/ci.yml)

A train e-ticketing website for Bangladesh, built step by step as a full-stack learning project.

> **Educational simulation. This is not an official Bangladesh Railway service.** You cannot buy real tickets here. Use only fictional passenger data and sandbox payment details.

## Live website

**<https://etrain-demo.vercel.app>**

The server is on a free plan. After a quiet time it sleeps, and then the first page can take about one minute.

## What it can do

| Who | What |
| --- | ---- |
| Everybody | Read the timetable, route and rating of 122 trains |
| Passenger | Register, search by route, date and class, choose seats on a live seat map, hold them for 8 minutes, pay in a sandbox (no real money), get a ticket with a QR code, cancel it and get a refund, buy a standing ticket, rate a journey |
| Counter staff | Sell tickets for cash, cancel them and pay money back |
| TTE (ticket examiner) | See who sits where on a running train, check tickets, give an empty seat to a standing passenger (50 taka, simulated) |
| Organizer | Add extra coaches and holiday trains, cancel a train |
| Admin | Give roles, cancel a train, read the feedback |

Two people can never get the same seat: the database itself refuses it.

## Try it

There is **no shared demo account**, because anybody could change its password. Your own account takes about one minute:

1. Open [Create an account](https://etrain-demo.vercel.app/register).
2. Fill in **invented** data. Never use a real NID or a password that you use somewhere else.

   | Field | Example of the form |
   | ----- | ------------------- |
   | Mobile number | 11 digits, starts with 013 to 019 |
   | NID number | any 10, 13 or 17 digits |
   | Email | any invented address, for example `name@example.com` |

3. The page shows your code in a pop-up. No email and no SMS is ever sent: you read them on the website, on the pages "Emails" and "SMS".
4. Search a train, and choose a seat. To pay, use the practice card in the [guide for shurjoPay](docs/setup/payment-sandboxes.md#try-a-payment).

The pages for the staff are not open on the live website, because a stranger could cancel trains there. On your own computer you can try all of them: see [Try the staff pages](#try-the-staff-pages).

## Tech stack

|              |                                                                                     |
| ------------ | ----------------------------------------------------------------------------------- |
| Backend      | Node.js, Express, Prisma, PostgreSQL, Redis, Zod, JWT, bcrypt, node-cron, Socket.IO |
| Frontend     | React, Vite, Tailwind CSS, React Router                                             |
| Tests        | Jest, Supertest, React Testing Library, Playwright, k6                              |
| Code quality | ESLint, Prettier, GitHub Actions                                                    |
| Online       | Vercel (website), Render (API), Supabase (PostgreSQL), Upstash (Redis)              |

Everything is written in JavaScript. A merge into `main` goes online automatically, after the checks on GitHub are green.

## Folders

| Folder               | What is inside                                      |
| -------------------- | --------------------------------------------------- |
| `backend/`           | Express API                                         |
| `frontend/`          | React website                                       |
| `e2e/`               | Browser tests that use the website and API together |
| `data/`              | Station and train data                              |
| `docs/`              | Requirements, rules, architecture, learning notes   |
| `.github/workflows/` | Automatic checks (CI) and deployment (CD)           |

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

Open <http://localhost:5173>. <http://localhost:5173/api/health> must answer `{"status":"ok"}`.

### Try the staff pages

1. Register one or more accounts with invented data.
2. Log out, and log in as the admin: the number is `ADMIN_PHONE` and the password is `ADMIN_PASSWORD` in your `backend/.env`.
3. Open <http://localhost:5173/admin>, find the account by its mobile number, and choose a new role: Counter staff, Organizer or TTE.
4. Log in with that account. Its pages are `/counter`, `/organizer` and `/tte`.

The TTE sees only trains that are running at this moment.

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

On GitHub, every pull request runs all tests except the load test.

## Known limitations

- **SSLCommerz** is built and tested with a fake copy of its server. A payment with its real sandbox was not possible yet, because the sandbox did not answer. shurjoPay works.
- **No real email or SMS.** The code therefore does not prove that an address or a number belongs to you.
- **Refunds, cash and train positions are simulated.** A train "moves" by its timetable, not by GPS.
- **The free server sleeps** after a quiet time.

## Documents

- [Requirements and their status](docs/REQUIREMENTS_TRACE.md)
- [Business rules](docs/BUSINESS_RULES.md)
- [Architecture](docs/ARCHITECTURE.md) and [diagrams](docs/ARCHITECTURE_DIAGRAMS.md)
- [Code map made with Graphify](docs/graph/README.md): how the files and functions are connected
- [Deployment: setup guide](docs/setup/deployment.md)
- [Payment sandboxes: setup guide](docs/setup/payment-sandboxes.md)
- [Online database and backups: setup guide](docs/setup/online-database.md)
- [PostgreSQL update on Windows](docs/setup/postgresql-update.md)
- [Learning log](docs/LEARNING_LOG.md)
