-- New values. They are not used in this file: PostgreSQL does not allow that in
-- the same transaction.
ALTER TYPE "OtpPurpose" ADD VALUE 'CANCEL_BOOKING';
ALTER TYPE "RefundReason" ADD VALUE 'CANCELLED_BY_USER';
ALTER TYPE "EmailType" ADD VALUE 'TICKET_CANCELLED';
ALTER TYPE "EmailType" ADD VALUE 'REFUND_PAID';

-- No refunds for tickets of these trips (BR-40). Organizers set it in P8.
ALTER TABLE "Trip" ADD COLUMN "specialOccasion" BOOLEAN NOT NULL DEFAULT false;

-- All old refunds are full refunds that still wait for the payout.
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'PAID');
ALTER TABLE "Refund"
    ADD COLUMN "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    ADD COLUMN "deductionPaisa" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "paidAt" TIMESTAMPTZ(3);

ALTER TABLE "Refund"
    ADD CONSTRAINT "Refund_deduction_check" CHECK ("deductionPaisa" >= 0),
    -- Paid exactly when there is a time of the payout.
    ADD CONSTRAINT "Refund_paidAt_check" CHECK (("status" = 'PAID') = ("paidAt" IS NOT NULL));

-- "Which refunds must be paid out now?", asked every minute
CREATE INDEX "Refund_status_createdAt_idx" ON "Refund"("status", "createdAt");
