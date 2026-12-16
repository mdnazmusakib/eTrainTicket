-- "A seat is free for you", one email and one SMS for each stop (BR-22).
ALTER TYPE "EmailType" ADD VALUE 'SEAT_FREE';

-- One booking can get this email at many stops, so the stop is part of the key.
ALTER TABLE "EmailOutbox" ADD COLUMN "stopIndex" INTEGER NOT NULL DEFAULT 0;
DROP INDEX "EmailOutbox_bookingId_type_key";
CREATE UNIQUE INDEX "EmailOutbox_bookingId_type_stopIndex_key" ON "EmailOutbox"("bookingId", "type", "stopIndex");

-- THE GUARD for the SMS: counter customers have no email row.
CREATE TABLE "SeatNotice" (
    "bookingId" INTEGER NOT NULL,
    "stopIndex" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SeatNotice_pkey" PRIMARY KEY ("bookingId", "stopIndex")
);
ALTER TABLE "SeatNotice" ADD CONSTRAINT "SeatNotice_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
