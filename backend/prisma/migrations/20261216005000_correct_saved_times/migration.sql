-- Corrects times that were saved before the app used UTC for every connection
-- (src/lib/prisma.js). Prisma sent 06:00 UTC without its zone, and a database with
-- Bangladesh time in its settings saved 06:00 in Bangladesh, which is 00:00 UTC.
--
-- The first AT TIME ZONE gives back the digits that Prisma sent (06:00). The second
-- one says what they mean: UTC. On a database that uses UTC, nothing changes.
--
-- Stop the server first: a running old server would save more wrong times.

UPDATE "Booking" SET
  "arrivalAt" = "arrivalAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  "createdAt" = "createdAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  "endedAt" = "endedAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  "expiresAt" = "expiresAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  "paymentStartedAt" = "paymentStartedAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "EmailOutbox" SET
  "sendAfter" = "sendAfter" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  "sentAt" = "sentAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "OtpCode" SET
  "expiresAt" = "expiresAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "Payment" SET
  "createdAt" = "createdAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  "finishedAt" = "finishedAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "RecentSearch" SET
  "searchedAt" = "searchedAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "RefreshToken" SET
  "expiresAt" = "expiresAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  "revokedAt" = "revokedAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "Refund" SET
  "createdAt" = "createdAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "SmsLog" SET
  "createdAt" = "createdAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "Trip" SET
  "departureAt" = "departureAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';

UPDATE "User" SET
  "createdAt" = "createdAt" AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC';
