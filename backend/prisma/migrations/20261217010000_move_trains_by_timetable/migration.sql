-- The timetable moves the trains now, and no button (BR-22, Sakib, 2026-12-16).

-- Where a train is can be calculated, so it is not saved. The check goes with it.
ALTER TABLE "Trip" DROP COLUMN "currentStopIndex";

-- "A seat is free for you" does not exist any more. These were only messages.
DELETE FROM "EmailOutbox" WHERE "type" = 'UPGRADE_OFFER';

-- Again one email of each type for a booking (R11.4).
DROP INDEX "EmailOutbox_bookingId_type_stopIndex_key";
ALTER TABLE "EmailOutbox" DROP COLUMN "stopIndex";
CREATE UNIQUE INDEX "EmailOutbox_bookingId_type_key" ON "EmailOutbox"("bookingId", "type");

-- PostgreSQL cannot remove a value from an enum, so a new one takes its place.
CREATE TYPE "EmailType_new" AS ENUM ('PURCHASE_CONFIRMATION', 'FEEDBACK_REQUEST', 'TICKET_CANCELLED', 'REFUND_PAID', 'TRIP_CANCELLED', 'UPGRADE_DONE');
ALTER TABLE "EmailOutbox" ALTER COLUMN "type" TYPE "EmailType_new"
    USING ("type"::text::"EmailType_new");
DROP TYPE "EmailType";
ALTER TYPE "EmailType_new" RENAME TO "EmailType";
