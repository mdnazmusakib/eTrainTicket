-- Changed by hand: rows that exist already need a value. Each one gets its own
-- random number, so nobody is logged out. New rows get it from our code.
ALTER TABLE "RefreshToken"
  ADD COLUMN "sessionId" UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "RefreshToken" ALTER COLUMN "sessionId" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "RefreshToken_sessionId_idx" ON "RefreshToken"("sessionId");
