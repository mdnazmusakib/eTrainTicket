-- New values. They are not used in this file: PostgreSQL does not allow that in
-- the same transaction.
ALTER TYPE "RefundReason" ADD VALUE 'CANCELLED_BY_RAILWAY';
ALTER TYPE "EmailType" ADD VALUE 'TRIP_CANCELLED';

-- Who has cancelled the trip, when and why (R22.11).
ALTER TABLE "Trip"
    ADD COLUMN "cancelledAt" TIMESTAMPTZ(3),
    ADD COLUMN "cancelReason" TEXT,
    ADD COLUMN "cancelledById" INTEGER,
    -- Never a cancelled trip without a reason, and no reason for a normal trip.
    ADD CONSTRAINT "Trip_cancel_check" CHECK (("cancelledAt" IS NULL) = ("cancelReason" IS NULL)),
    ADD CONSTRAINT "Trip_cancelledById_fkey" FOREIGN KEY ("cancelledById")
        REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
