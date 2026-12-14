-- Prisma cannot write these rules, so this file is written by hand.
--
-- They are the last guard: validators/fields.js checks the same things first and
-- gives friendly messages. These rules only matter when our code has a bug, or
-- when someone changes the data without our app.

ALTER TABLE "User"
  -- Spaces alone are not a name.
  ADD CONSTRAINT "User_name_check"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 100),

  -- Lower case, or A@x.com and a@x.com could be two accounts.
  ADD CONSTRAINT "User_email_check"
    CHECK ("email" = lower("email") AND "email" LIKE '_%@_%'),

  ADD CONSTRAINT "User_phone_check"
    CHECK ("phone" ~ '^01[3-9][0-9]{8}$'),

  ADD CONSTRAINT "User_nid_check"
    CHECK ("nid" ~ '^([0-9]{10}|[0-9]{13}|[0-9]{17})$'),

  -- A bcrypt hash always looks like this. So a password in plain text can never
  -- be stored by mistake.
  ADD CONSTRAINT "User_passwordHash_check"
    CHECK ("passwordHash" ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$');

-- Only one admin (R1.5). The index contains only the rows of admins, and in it
-- each role may appear once.
CREATE UNIQUE INDEX "User_one_admin_key" ON "User" ("role") WHERE "role" = 'ADMIN';
