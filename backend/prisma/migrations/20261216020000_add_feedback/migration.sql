-- AlterEnum
ALTER TYPE "EmailType" ADD VALUE 'FEEDBACK_REQUEST';

-- AlterEnum
ALTER TYPE "EmailStatus" ADD VALUE 'CANCELLED';

-- CreateTable
CREATE TABLE "Feedback" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "stars" INTEGER,
    "review" TEXT,
    "complaint" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainRating" (
    "trainId" INTEGER NOT NULL,
    "starsSum" INTEGER NOT NULL,
    "ratingCount" INTEGER NOT NULL,

    CONSTRAINT "TrainRating_pkey" PRIMARY KEY ("trainId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Feedback_bookingId_key" ON "Feedback"("bookingId");

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainRating" ADD CONSTRAINT "TrainRating_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The rules below cannot be written in schema.prisma.
ALTER TABLE "Feedback"
  ADD CONSTRAINT "Feedback_stars_check"
    CHECK ("stars" BETWEEN 1 AND 5),

  ADD CONSTRAINT "Feedback_text_check"
    CHECK (char_length("review") BETWEEN 1 AND 1000
       AND char_length("complaint") BETWEEN 1 AND 1000),

  -- An empty feedback would use up the only chance of the passenger.
  ADD CONSTRAINT "Feedback_not_empty_check"
    CHECK (num_nonnulls("stars", "review", "complaint") > 0);

ALTER TABLE "TrainRating"
  -- Every rating adds 1 to 5 stars, so other sums are always a mistake.
  ADD CONSTRAINT "TrainRating_sum_check"
    CHECK ("ratingCount" > 0
       AND "starsSum" BETWEEN "ratingCount" AND "ratingCount" * 5);
