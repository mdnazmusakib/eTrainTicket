-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('TEST', 'SSLCOMMERZ', 'SHURJOPAY');

-- AlterTable: all payments before this day used our test page.
ALTER TABLE "Payment" ADD COLUMN "provider" "PaymentProvider" NOT NULL DEFAULT 'TEST',
ADD COLUMN "reference" TEXT;

-- A new payment must always say its company, so there is no default.
ALTER TABLE "Payment" ALTER COLUMN "provider" DROP DEFAULT;
