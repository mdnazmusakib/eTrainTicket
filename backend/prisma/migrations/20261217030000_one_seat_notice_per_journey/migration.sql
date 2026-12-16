-- "A seat is free" comes once for each journey, not at each stop (Sakib, 2026-12-16).

-- A booking can already have more than one. The first one stays.
DELETE FROM "SeatNotice" later USING "SeatNotice" first
WHERE later."bookingId" = first."bookingId" AND later."stopIndex" > first."stopIndex";
ALTER TABLE "SeatNotice" DROP CONSTRAINT "SeatNotice_pkey";
ALTER TABLE "SeatNotice" ADD CONSTRAINT "SeatNotice_pkey" PRIMARY KEY ("bookingId");

-- Again one email of each type for a booking (R11.4).
DELETE FROM "EmailOutbox" later USING "EmailOutbox" first
WHERE later."bookingId" = first."bookingId" AND later."type" = first."type" AND later.id > first.id;
DROP INDEX "EmailOutbox_bookingId_type_stopIndex_key";
CREATE UNIQUE INDEX "EmailOutbox_bookingId_type_key" ON "EmailOutbox"("bookingId", "type");
