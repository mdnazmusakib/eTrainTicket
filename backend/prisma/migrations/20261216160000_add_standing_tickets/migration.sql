-- Standing tickets: a place in a SHOVAN coach, but no seat (R8.4, R12, BR-21).
ALTER TABLE "Booking"
    ADD COLUMN "isStanding" BOOLEAN NOT NULL DEFAULT false,
    -- Prisma cannot write checks. Only in normal SHOVAN coaches, and never from
    -- the quota of a station: they are sold later than that.
    ADD CONSTRAINT "Booking_isStanding_check" CHECK (
        NOT "isStanding"
        OR ("classCode" = 'SHOVAN' AND NOT "isExtra" AND NOT "usesQuota")
    );

-- Empty = a standing ticket.
ALTER TABLE "BookingSeat" ALTER COLUMN "seatNumber" DROP NOT NULL;

-- How many people stand in a coach on one part of the route.
CREATE TABLE "StandingCount" (
    "coachId" INTEGER NOT NULL,
    "segmentIndex" INTEGER NOT NULL,
    "used" INTEGER NOT NULL,

    CONSTRAINT "StandingCount_pkey" PRIMARY KEY ("coachId", "segmentIndex"),
    -- THE GUARD for the limit of 5 (R12.2).
    CONSTRAINT "StandingCount_used_check" CHECK ("used" BETWEEN 0 AND 5),
    CONSTRAINT "StandingCount_coachId_fkey" FOREIGN KEY ("coachId")
        REFERENCES "Coach"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Who has a standing ticket on a trip now. The key is THE GUARD for "one for each
-- person". The NID is written as in DailyTicketCount: 17 digits without the year.
CREATE TABLE "StandingPassenger" (
    "tripId" INTEGER NOT NULL,
    "nid" TEXT NOT NULL,

    CONSTRAINT "StandingPassenger_pkey" PRIMARY KEY ("tripId", "nid"),
    CONSTRAINT "StandingPassenger_tripId_fkey" FOREIGN KEY ("tripId")
        REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
