-- CreateEnum
CREATE TYPE "CoachClass" AS ENUM ('AC_B', 'AC_S', 'SNIGDHA', 'F_BERTH', 'F_CHAIR', 'F_SEAT', 'S_CHAIR', 'SHOVAN');

-- CreateTable
CREATE TABLE "Trip" (
    "id" SERIAL NOT NULL,
    "trainId" INTEGER NOT NULL,
    "serviceDate" DATE NOT NULL,
    "departureAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Coach" (
    "id" SERIAL NOT NULL,
    "tripId" INTEGER NOT NULL,
    "classCode" "CoachClass" NOT NULL,
    "code" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "seatCount" INTEGER NOT NULL,

    CONSTRAINT "Coach_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Trip_serviceDate_idx" ON "Trip"("serviceDate");

-- CreateIndex
CREATE UNIQUE INDEX "Trip_trainId_serviceDate_key" ON "Trip"("trainId", "serviceDate");

-- CreateIndex
CREATE UNIQUE INDEX "Coach_tripId_code_key" ON "Coach"("tripId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Coach_tripId_position_key" ON "Coach"("tripId", "position");

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Coach" ADD CONSTRAINT "Coach_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
