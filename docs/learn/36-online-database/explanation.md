# Task 36: online database, Redis and backups (P9 part 3)

Date: 2026-12-17. Requirements: DB2, DB3, DB4, DB6, DB7. Decisions: AD-106 (changed), AD-108 to AD-112. Guides: [online database](../../setup/online-database.md), [PostgreSQL update](../../setup/postgresql-update.md).

Only the backup has a beginner version ([backup.beginner.js](beginner/backup.beginner.js)). The other parts are short, and a simpler version would simply be unsafe.

## 1. What changes when a database is on the internet?

On your PC, only your PC can reach PostgreSQL. Online, everybody can knock at the door. So there are four new questions:

| Question | Answer in this task |
|---|---|
| Can somebody read the data on the way? | No: encryption (TLS) |
| Do we really talk to our database? | We check its certificate |
| What can an attacker do who takes over our app? | Only what the app user can do: no table can be deleted |
| What if everything is lost? | A backup every day, and we tried to restore one |

## 2. The connection (`src/lib/databaseConnection.js`)

| Line | What it does |
|---|---|
| 20 | `isOnPc`: is the host `localhost`, `127.0.0.1` or `::1`? It compares the whole name, so `localhost.evil.com` is not "this PC" |
| 27 | `readCertificate`: stops with a clear message when the file is missing |
| 48 | `toConnection`: the settings for the package `pg` |

`createPrismaClient` (`src/lib/prisma.js`, line 34) calls it. So the server, the seed and all commands have the same rules.

**`rejectUnauthorized: true` with `ca`.** Encryption alone is not enough. Think of a letter in a locked box: nobody on the way can read it, but did you give the box to the right person? An attacker in the middle could say "I am Supabase", and you would send the password, perfectly encrypted, to them. The certificate is the identity card. `ca` says who may issue the card.

**`url.search = ''`.** Somebody could write `?sslmode=disable` at the end of the address, and the package would obey. We remove it.

**`max: 7`.** Supabase gives 15 connections. During an update, the old and the new server run together: 2 × 7 = 14, and one is left for a backup.

**Example:** the address has the host `aws-1-ap-southeast-1.pooler.supabase.com`. That is not this PC, so we read the certificate, connect, and check the card of the server. If it is wrong: "unable to verify the first certificate", and no password was sent.

## 3. Two users (`prisma/online/roles.js`)

| Line | Function | What it does |
|---|---|---|
| 16 | `toSavedPassword` | makes the hash of the password, in the way PostgreSQL saves it |
| 37 | `prepareUsers` | before the migrations: the user `etrain_app`, and the rights for all later tables |
| 72 | `giveRights` | after the migrations: the rights for the tables that exist |
| 95 | `findApiUsers` | the users of the Data API. Only Supabase has them |

**Why both, before and after?** `ALTER DEFAULT PRIVILEGES` works only for tables that come later, `GRANT ... ON ALL TABLES` only for tables that exist. With both, a new migration cannot forget the rights.

**Why do we hash the password ourselves?** Supabase writes commands like `CREATE ROLE` into its log. With the plain password in the command, everybody who can read the log would have it.

**What can the app user do?** `SELECT`, `INSERT`, `UPDATE`, `DELETE`. Not `DROP`, `ALTER`, `TRUNCATE` or `CREATE`. Honestly: an attacker with this user could still delete all rows. That is why there is also a backup.

## 4. The commands (`prisma/online/`)

| File | Line | What it does |
|---|---|---|
| `settings.js` | 72 | `readOnlineSettings` reads `backend/.env.online`. An own file, so `npm run db:migrate` can never touch the online database |
| `settings.js` | 102 | `runCommand` hides passwords in error messages |
| `setup.js` | 55 | users, migrations, rights, then the first data **as the app user**. If a right is missing, we see it here, and not later on the website |
| `check.js` | 32 | `attempt` tries something forbidden in a transaction and always takes it back |
| `check.js` | 94 | `checkEncryption`: without encryption, and without our certificate |
| `check.js` | 115 | `checkDataApi`: with the public key |
| `answers.js` | 27 | `judgeDataApi`: is this door closed, open, or is it unclear? |
| `backup.js` | 25 | the backup |
| `restoreTest.js` | 48 | makes a new server, restores, counts, deletes the server |

**A good attack test must know why it failed.** `attempt` accepts only the error `42501` ("no right"). A wrong table name would also be an error, and a lazy test would say "refused, good!".

**"No data" is not the same as "closed".** The first real check got the answer `503 PGRST002` from the Data API, and my command said `OK`. That was too easy: a 5xx error can be gone tomorrow. Now only a clear "no" (401, 403, 404, 406) counts as `OK`, and everything else says `LOOK`.

## 5. The backup: beginner and industrial

| | Beginner | Industrial | Why |
|---|---|---|---|
| Password | in the arguments of `pg_dump` | in the environment | every program on the PC can see the arguments of other programs |
| File name | the final name from the start | `.part` first, renamed at the end | if the internet stops in the middle, the beginner version leaves half a file that looks good, and it has replaced the good one from the morning |
| Check | none | `pg_restore --list` must show the bookings | an empty file is no backup |
| Old files | older than 14 days | all except the newest 14 | PC off for three weeks: the beginner version deletes **all** old backups |
| Other files | deletes them too | only names like `etrain-online-2026-12-17.dump` | your photos in this folder are safe |
| Failure | a long error on the screen | one line in `backup.log`, and exit code 1 | Windows runs it when nobody looks |
| Folder | any | never inside the project | the project is public |

## 6. The limit of each user is now in memory (`src/container.js`, lines 91 to 96)

Upstash gives 500,000 commands in a month for free. One check of a sliding window costs 5 commands, and this check runs for **every** request. After 100,000 requests, login limits and seat locks would have no Redis any more.

So `requestLimiter` uses the memory of the server. The other limits (login, codes, holds) stay in Redis. The price: after a restart, the count starts at 0. For a window of one minute, that is fine. With two servers, each would count alone; then we would have to think again.

## 7. One Redis, two names (`src/server.js`, line 47)

The PC writes `etrain:cache:...`, the website `etrain-online:cache:...`. Without this, the website could show a search from the database of your PC.

## 8. Tests

| File | What it looks at |
|---|---|
| `tests/unit/databaseConnection.test.js` | the connection rules. One test starts a false server that says "no encryption here", and counts the bytes: the app sends only 8, no name and no password |
| `tests/unit/onlineDatabase.test.js` | settings, hidden passwords, the hash (with the official example of RFC 7677), which backups go, a failed backup |
| `tests/api/allRoutes.test.js` | the limit of a user does not ask Redis |
| CI, step "Try the commands for the online database" | the real setup and the real attacks, on PostgreSQL 17 |

**Tried by hand** on a small test server on this PC, with its own certificate: setup twice, all attacks, a wrong certificate, a connection without encryption, a backup with 16 old files, and a real restore (122 trains, 1,300 trips).

**Found while trying:** the first restore failed, because the new server has an empty "public" already. That is exactly why a backup must be tried. Now `pg_restore` uses `--clean --if-exists`.

**Found by a planted bug:** I gave the app user a right too many and then ran the correct setup again. The wrong right was still there, because `GRANT` only adds. Now the setup first takes all rights away, and then gives the right ones, in one transaction. So a running website never sees the moment in between.

**5 planted bugs, all found:** certificate not checked, encryption switched off by the address, the wrong backups deleted, the limit in Redis again, and too many rights for the app user.

## 9. The result with the real Supabase (2026-12-17)

Sakib ran all commands: no attack worked, the Data API is off, the backup (258 KB) was restored with 122 trains and 1,300 trips, and the server started with the online database. Windows makes a backup every day at 20:00. Still open for part 4: the real server on Render with this database.

## 10. Packages

None added, none removed.
