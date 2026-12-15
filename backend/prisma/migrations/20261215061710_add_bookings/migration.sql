-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('HELD', 'PENDING_PAYMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Booking" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "tripId" INTEGER NOT NULL,
    "classCode" "CoachClass" NOT NULL,
    "fromStopIndex" INTEGER NOT NULL,
    "toStopIndex" INTEGER NOT NULL,
    "status" "BookingStatus" NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "usesQuota" BOOLEAN NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "paymentStartedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingSeat" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "coachId" INTEGER NOT NULL,
    "seatNumber" INTEGER NOT NULL,
    "basePaisa" INTEGER NOT NULL,
    "serviceChargePaisa" INTEGER NOT NULL,

    CONSTRAINT "BookingSeat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatReservation" (
    "coachId" INTEGER NOT NULL,
    "seatNumber" INTEGER NOT NULL,
    "segmentIndex" INTEGER NOT NULL,
    "bookingSeatId" INTEGER NOT NULL,

    CONSTRAINT "SeatReservation_pkey" PRIMARY KEY ("coachId","seatNumber","segmentIndex")
);

-- CreateTable
CREATE TABLE "DailyTicketCount" (
    "nid" TEXT NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "DailyTicketCount_pkey" PRIMARY KEY ("nid","purchaseDate")
);

-- CreateTable
CREATE TABLE "QuotaAllocation" (
    "tripId" INTEGER NOT NULL,
    "classCode" "CoachClass" NOT NULL,
    "boardingStopIndex" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "used" INTEGER NOT NULL,

    CONSTRAINT "QuotaAllocation_pkey" PRIMARY KEY ("tripId","classCode","boardingStopIndex")
);

-- CreateIndex
CREATE INDEX "Booking_userId_id_idx" ON "Booking"("userId", "id");

-- CreateIndex
CREATE INDEX "Booking_status_expiresAt_idx" ON "Booking"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Booking_tripId_idx" ON "Booking"("tripId");

-- CreateIndex
CREATE INDEX "BookingSeat_bookingId_idx" ON "BookingSeat"("bookingId");

-- CreateIndex
CREATE INDEX "BookingSeat_coachId_idx" ON "BookingSeat"("coachId");

-- CreateIndex
CREATE INDEX "SeatReservation_bookingSeatId_idx" ON "SeatReservation"("bookingSeatId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeat" ADD CONSTRAINT "BookingSeat_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeat" ADD CONSTRAINT "BookingSeat_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatReservation" ADD CONSTRAINT "SeatReservation_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatReservation" ADD CONSTRAINT "SeatReservation_bookingSeatId_fkey" FOREIGN KEY ("bookingSeatId") REFERENCES "BookingSeat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotaAllocation" ADD CONSTRAINT "QuotaAllocation_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma cannot write the rules below, so they are written by hand.
--
-- The services check the same things first and give friendly messages. These
-- rules are the last guard, when our code has a bug or many requests come together.

-- Nobody has more than 4 tickets per day (BR-08).
ALTER TABLE "DailyTicketCount"
  ADD CONSTRAINT "DailyTicketCount_count_check" CHECK ("count" BETWEEN 0 AND 4);

-- A station never sells more than its quota (R7.8).
ALTER TABLE "QuotaAllocation"
  ADD CONSTRAINT "QuotaAllocation_used_check" CHECK ("used" BETWEEN 0 AND "total");

ALTER TABLE "Booking"
  -- A journey goes forward, and at least to the next stop.
  ADD CONSTRAINT "Booking_stops_check"
    CHECK ("fromStopIndex" >= 0 AND "fromStopIndex" < "toStopIndex"),

  -- Nobody can be paying when the payment has never started.
  ADD CONSTRAINT "Booking_payment_check"
    CHECK ("status" <> 'PENDING_PAYMENT' OR "paymentStartedAt" IS NOT NULL);

ALTER TABLE "BookingSeat"
  ADD CONSTRAINT "BookingSeat_values_check"
    CHECK ("seatNumber" > 0 AND "basePaisa" > 0 AND "serviceChargePaisa" >= 0);
