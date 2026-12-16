-- Tickets that were paid before this version have no feedback email yet. Only
-- journeys that are not over get one (Sakib, 2026-12-15).
--
-- WHY its own migration: PostgreSQL cannot use a new enum value in the same
-- transaction that adds it.
INSERT INTO "EmailOutbox" ("bookingId", "type", "toEmail", "sendAfter")
SELECT booking.id, 'FEEDBACK_REQUEST', owner.email,
       booking."arrivalAt" + INTERVAL '1 hour'
FROM "Booking" booking
JOIN "User" owner ON owner.id = booking."userId"
WHERE booking.status = 'CONFIRMED' AND booking."arrivalAt" > now()
ON CONFLICT ("bookingId", "type") DO NOTHING;
