-- The ticket counter: customers without an account, who pay in cash (R1.9, BR-06).
CREATE TYPE "BookingChannel" AS ENUM ('ONLINE', 'COUNTER');
ALTER TYPE "PaymentProvider" ADD VALUE 'CASH';

ALTER TABLE "Booking"
    ADD COLUMN "channel" "BookingChannel" NOT NULL DEFAULT 'ONLINE',
    ADD COLUMN "customerName" TEXT,
    ADD COLUMN "customerPhone" TEXT,
    ADD COLUMN "customerNid" TEXT,
    ADD COLUMN "soldById" INTEGER,
    ALTER COLUMN "userId" DROP NOT NULL,
    ADD CONSTRAINT "Booking_soldById_fkey" FOREIGN KEY ("soldById")
        REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    -- Prisma cannot write checks. An online booking has an account. A counter
    -- booking has a customer and a seller, and never an account.
    ADD CONSTRAINT "Booking_channel_check" CHECK (
        CASE "channel"
            WHEN 'ONLINE' THEN
                "userId" IS NOT NULL
                AND num_nonnulls("customerName", "customerPhone", "customerNid", "soldById") = 0
            ELSE
                "userId" IS NULL
                AND num_nonnulls("customerName", "customerPhone", "customerNid", "soldById") = 4
        END
    ),
    -- The same rules as in the table of the users.
    ADD CONSTRAINT "Booking_customerName_check"
        CHECK (char_length(btrim("customerName")) BETWEEN 1 AND 100),
    ADD CONSTRAINT "Booking_customerPhone_check"
        CHECK ("customerPhone" ~ '^01[3-9][0-9]{8}$'),
    ADD CONSTRAINT "Booking_customerNid_check"
        CHECK ("customerNid" ~ '^([0-9]{10}|[0-9]{13}|[0-9]{17})$');
CREATE INDEX "Booking_soldById_purchaseDate_idx" ON "Booking"("soldById", "purchaseDate");

ALTER TABLE "Refund"
    ADD COLUMN "paidById" INTEGER,
    ADD CONSTRAINT "Refund_paidById_fkey" FOREIGN KEY ("paidById")
        REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Refund_paidById_check" CHECK ("paidById" IS NULL OR "status" = 'PAID');
CREATE INDEX "Refund_paidById_paidAt_idx" ON "Refund"("paidById", "paidAt");

-- A customer of the counter has no account.
ALTER TABLE "SmsLog" ALTER COLUMN "userId" DROP NOT NULL;

-- 17 digits are the year of birth and then the old 13 digits: the same person.
-- From now on, both use one row for the limit of 4 tickets (BR-08). First the sum
-- of both rows, then the long one goes away.
INSERT INTO "DailyTicketCount" AS day ("nid", "purchaseDate", "count")
SELECT right("nid", 13), "purchaseDate", "count" FROM "DailyTicketCount"
WHERE char_length("nid") = 17
ON CONFLICT ("nid", "purchaseDate")
DO UPDATE SET "count" = LEAST(4, day."count" + EXCLUDED."count");
DELETE FROM "DailyTicketCount" WHERE char_length("nid") = 17;
