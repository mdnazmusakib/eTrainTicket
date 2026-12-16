-- The change from a standing ticket to a seat, while the train is running (R8.5,
-- R8.6, R1.12, BR-22).

-- Where the train is. Only the button of the TTE changes it.
ALTER TABLE "Trip"
    ADD COLUMN "currentStopIndex" INTEGER,
    ADD CONSTRAINT "Trip_currentStopIndex_check" CHECK ("currentStopIndex" >= 0);

CREATE TYPE "UpgradeStatus" AS ENUM ('HELD', 'DONE', 'EXPIRED', 'RELEASED');

CREATE TABLE "SeatUpgrade" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "coachId" INTEGER NOT NULL,
    "seatNumber" INTEGER NOT NULL,
    "fromStopIndex" INTEGER NOT NULL,
    "status" "UpgradeStatus" NOT NULL,
    "pricePaisa" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "doneById" INTEGER,

    CONSTRAINT "SeatUpgrade_pkey" PRIMARY KEY ("id"),
    -- Prisma cannot write checks.
    CONSTRAINT "SeatUpgrade_endedAt_check" CHECK (("status" = 'HELD') = ("endedAt" IS NULL)),
    CONSTRAINT "SeatUpgrade_doneById_check" CHECK ("doneById" IS NULL OR "status" = 'DONE'),
    CONSTRAINT "SeatUpgrade_bookingId_fkey" FOREIGN KEY ("bookingId")
        REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SeatUpgrade_coachId_fkey" FOREIGN KEY ("coachId")
        REFERENCES "Coach"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SeatUpgrade_doneById_fkey" FOREIGN KEY ("doneById")
        REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "SeatUpgrade_bookingId_idx" ON "SeatUpgrade"("bookingId");
CREATE INDEX "SeatUpgrade_status_expiresAt_idx" ON "SeatUpgrade"("status", "expiresAt");
CREATE INDEX "SeatUpgrade_doneById_endedAt_idx" ON "SeatUpgrade"("doneById", "endedAt");
-- THE GUARD: a passenger can never pay online and get a second seat from the TTE.
CREATE UNIQUE INDEX "SeatUpgrade_one_active_key" ON "SeatUpgrade" ("bookingId")
    WHERE "status" IN ('HELD', 'DONE');

-- A payment is for the ticket, or for the change to a seat.
ALTER TABLE "Payment"
    ADD COLUMN "upgradeId" INTEGER,
    ADD CONSTRAINT "Payment_upgradeId_fkey" FOREIGN KEY ("upgradeId")
        REFERENCES "SeatUpgrade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Before: one PAID payment for each booking. Now one for the ticket, and one for
-- the change.
DROP INDEX "Payment_one_paid_key";
CREATE UNIQUE INDEX "Payment_one_paid_key" ON "Payment" ("bookingId")
    WHERE "status" = 'PAID' AND "upgradeId" IS NULL;
CREATE UNIQUE INDEX "Payment_one_paid_upgrade_key" ON "Payment" ("upgradeId")
    WHERE "status" = 'PAID';

-- "A seat is free for you" can go out again at the next station.
ALTER TYPE "EmailType" ADD VALUE 'UPGRADE_OFFER';
ALTER TYPE "EmailType" ADD VALUE 'UPGRADE_DONE';
ALTER TABLE "EmailOutbox" ADD COLUMN "stopIndex" INTEGER NOT NULL DEFAULT 0;
DROP INDEX "EmailOutbox_bookingId_type_key";
CREATE UNIQUE INDEX "EmailOutbox_bookingId_type_stopIndex_key"
    ON "EmailOutbox"("bookingId", "type", "stopIndex");
