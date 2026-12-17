-- XTRA coaches for a period (R25.1, BR-40).
CREATE TABLE "ExtraCoachPlan" (
    "id" SERIAL NOT NULL,
    "trainId" INTEGER NOT NULL,
    "classCode" "CoachClass" NOT NULL,
    "coachCount" INTEGER NOT NULL,
    "firstDate" DATE NOT NULL,
    "lastDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "removedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ExtraCoachPlan_pkey" PRIMARY KEY ("id"),
    -- Prisma cannot write these two checks.
    CONSTRAINT "ExtraCoachPlan_coachCount_check" CHECK ("coachCount" BETWEEN 1 AND 5),
    CONSTRAINT "ExtraCoachPlan_period_check" CHECK ("firstDate" <= "lastDate"),
    CONSTRAINT "ExtraCoachPlan_trainId_fkey" FOREIGN KEY ("trainId")
        REFERENCES "Train"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ExtraCoachPlan_trainId_lastDate_idx" ON "ExtraCoachPlan"("trainId", "lastDate");

-- All coaches until now are normal ones, so both columns start empty.
ALTER TABLE "Coach"
    ADD COLUMN "planId" INTEGER,
    ADD COLUMN "removedAt" TIMESTAMPTZ(3),
    ADD CONSTRAINT "Coach_planId_fkey" FOREIGN KEY ("planId")
        REFERENCES "ExtraCoachPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    -- A normal coach always stays on its train.
    ADD CONSTRAINT "Coach_removedAt_check" CHECK ("removedAt" IS NULL OR "planId" IS NOT NULL);
CREATE INDEX "Coach_tripId_idx" ON "Coach"("tripId");
CREATE INDEX "Coach_planId_idx" ON "Coach"("planId");

-- Two coaches with one name are still impossible, but a removed coach does not
-- count any more. Prisma cannot write a unique index with a condition.
DROP INDEX "Coach_tripId_code_key";
DROP INDEX "Coach_tripId_position_key";
CREATE UNIQUE INDEX "Coach_active_code_key" ON "Coach"("tripId", "code") WHERE "removedAt" IS NULL;
CREATE UNIQUE INDEX "Coach_active_position_key" ON "Coach"("tripId", "position") WHERE "removedAt" IS NULL;

ALTER TABLE "Booking" ADD COLUMN "isExtra" BOOLEAN NOT NULL DEFAULT false;

-- XTRA coaches have their own seats for each station, so the key needs it too.
ALTER TABLE "QuotaAllocation"
    ADD COLUMN "isExtra" BOOLEAN NOT NULL DEFAULT false,
    DROP CONSTRAINT "QuotaAllocation_pkey",
    ADD CONSTRAINT "QuotaAllocation_pkey"
        PRIMARY KEY ("tripId", "classCode", "isExtra", "boardingStopIndex");
