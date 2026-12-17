-- CreateEnum
CREATE TYPE "EmailType" AS ENUM ('PURCHASE_CONFIRMATION');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- DropIndex
DROP INDEX "Booking_userId_id_idx";

-- AlterTable
-- Changed by hand: "arrivalAt" is empty first, because old bookings have no value.
ALTER TABLE "Booking" ADD COLUMN     "arrivalAt" TIMESTAMPTZ(3),
ADD COLUMN     "pnr" TEXT;

-- Old bookings get their arrival time from the timetable, 6 hours back from
-- Bangladesh to UTC. WHY not AT TIME ZONE: Prisma writes the UTC time without its
-- zone, and the database adds the zone of its own settings. The cast does the same.
UPDATE "Booking" booking
SET "arrivalAt" = (
  trip."serviceDate"
  + make_interval(days => stop."arriveDayOffset", mins => stop."arriveMin", hours => -6)
)::timestamptz
FROM "Trip" trip
JOIN "TrainStop" stop ON stop."trainId" = trip."trainId"
WHERE trip.id = booking."tripId" AND stop."stopIndex" = booking."toStopIndex";

ALTER TABLE "Booking" ALTER COLUMN "arrivalAt" SET NOT NULL;

-- Old paid bookings get a PNR, made like in src/lib/pnr.js. A random UUID has 16
-- bytes. Bytes 6 and 8 are not fully random, so we take 10 of the others.
WITH random AS MATERIALIZED (
  SELECT id, uuid_send(gen_random_uuid()) AS bytes
  FROM "Booking"
  WHERE status = 'CONFIRMED'
)
UPDATE "Booking" booking
SET "pnr" = (
  SELECT string_agg(
    substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', get_byte(random.bytes, i) % 32 + 1, 1),
    ''
  )
  FROM unnest(ARRAY[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) AS i
)
FROM random
WHERE random.id = booking.id;

-- CreateTable
CREATE TABLE "EmailOutbox" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "type" "EmailType" NOT NULL,
    "toEmail" TEXT NOT NULL,
    "sendAfter" TIMESTAMPTZ(3) NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailOutbox_status_sendAfter_idx" ON "EmailOutbox"("status", "sendAfter");

-- CreateIndex
CREATE UNIQUE INDEX "EmailOutbox_bookingId_type_key" ON "EmailOutbox"("bookingId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_pnr_key" ON "Booking"("pnr");

-- CreateIndex
CREATE INDEX "Booking_userId_arrivalAt_id_idx" ON "Booking"("userId", "arrivalAt", "id");

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The rules below cannot be written in schema.prisma.
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_pnr_check"
    CHECK ("pnr" ~ '^[2-9A-HJ-NP-Z]{10}$'),

  -- Nobody can pay and then have no ticket.
  ADD CONSTRAINT "Booking_paid_pnr_check"
    CHECK ("status" <> 'CONFIRMED' OR "pnr" IS NOT NULL);
