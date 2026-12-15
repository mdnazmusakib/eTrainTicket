# The database stores the real time

Branch: `fix/database-utc`. Decision: AD-60. There is only one version of the code, because the fix is one setting.

## 1. The idea

A moment is the same everywhere. Only the clocks show it differently:

| Moment | Clock in Bangladesh | UTC (world time) |
|---|---|---|
| The train leaves | 12:00 | 06:00 |

The normal way: **store UTC, show Bangladesh time.** The pages always showed Bangladesh time, and still do.

## 2. What was wrong

1. Our code wants to save 12:00 in Bangladesh. Prisma sends the text `06:00`, and means UTC. But it does not say "UTC".
2. PostgreSQL on this PC has Bangladesh time in its settings. So it understood "06:00 in Bangladesh", which is 6 hours too early.
3. When reading, the same mistake happened backwards. So the app showed 12:00 again.

**Two mistakes hid each other.** Nobody could see it on this PC. But on a server with UTC, the same data would be 6 hours wrong.

## 3. The fix

| File | Lines | What it does |
|---|---|---|
| `backend/src/lib/prisma.js` | 24-30 | `options: '-c timezone=UTC'`: every new connection tells PostgreSQL "my times are UTC" |
| `backend/prisma/migrations/20261216005000_correct_saved_times` | all | Corrects 17 columns in 10 tables, once |
| `backend/tests/integration/databaseTime.test.js` | all | Two tests with the real stored moment |

### The migration, step by step

```sql
"departureAt" = "departureAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC'
```

1. The stored moment is wrong: 06:00 in Bangladesh.
2. The first `AT TIME ZONE` gives back only the digits: `06:00`. This is what Prisma sent.
3. The second `AT TIME ZONE 'UTC'` says what the digits mean: 06:00 UTC, which is 12:00 in Bangladesh.

On a database with UTC, both steps cancel each other, so nothing changes. So the same migration is safe on GitHub and online.

**Why not simply "+ 6 hours"?** On a UTC server this would make right times wrong.

## 4. What can go wrong

- **An old server runs during the migration:** it would save more wrong times. So stop the server first.
- **The new server runs before the migration:** old times look 6 hours too early, and new ones are right. Then nobody can correct them together. So: stop, backup, migrate, start.
- **The migration runs twice:** Prisma remembers every migration in `_prisma_migrations`, and runs each one only once.

## 5. Tests

The test changes the test database to Bangladesh time first. **Why?** On GitHub, PostgreSQL uses UTC anyway, so the bug would be invisible there.

Then it saves noon and asks for the seconds since 1970. This number is the same in every zone. `toEqual(NOON)` alone would not find the bug, because reading made the same mistake backwards.

- **Planted bug:** without the setting, both tests fail (1797206400000 instead of 1797228000000, exactly 6 hours).
- **Migration:** tried on the test database with 188 saved times from old tests. Before: every one was 6 hours wrong. After: all right, and the app shows exactly the same times. The table `Refund` was empty.
