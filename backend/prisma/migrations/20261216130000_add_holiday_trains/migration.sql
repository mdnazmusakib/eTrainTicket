-- Holiday trains: trains that run only for a period (R2.3, BR-40).
CREATE TABLE "HolidayTrain" (
    "trainId" INTEGER NOT NULL,
    "firstDate" DATE NOT NULL,
    "lastDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "removedAt" TIMESTAMPTZ(3),

    CONSTRAINT "HolidayTrain_pkey" PRIMARY KEY ("trainId"),
    -- Prisma cannot write checks.
    CONSTRAINT "HolidayTrain_period_check" CHECK ("firstDate" <= "lastDate"),
    CONSTRAINT "HolidayTrain_trainId_fkey" FOREIGN KEY ("trainId")
        REFERENCES "Train"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HolidayTrain_lastDate_idx" ON "HolidayTrain"("lastDate");

CREATE TABLE "HolidayTrainCoach" (
    "trainId" INTEGER NOT NULL,
    "classCode" "CoachClass" NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "HolidayTrainCoach_pkey" PRIMARY KEY ("trainId", "classCode"),
    CONSTRAINT "HolidayTrainCoach_count_check" CHECK ("count" BETWEEN 1 AND 21),
    CONSTRAINT "HolidayTrainCoach_trainId_fkey" FOREIGN KEY ("trainId")
        REFERENCES "HolidayTrain"("trainId") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The numbers 901 to 999 are only for holiday trains, and they have no others.
ALTER TABLE "Train" ADD CONSTRAINT "Train_special_number_check"
    CHECK ("isSpecial" = ("number" BETWEEN 901 AND 999));

-- Only a day of a holiday train can be removed. A normal train can be cancelled.
ALTER TABLE "Trip"
    ADD COLUMN "removedAt" TIMESTAMPTZ(3),
    ADD CONSTRAINT "Trip_removedAt_check" CHECK ("removedAt" IS NULL OR "specialOccasion");
