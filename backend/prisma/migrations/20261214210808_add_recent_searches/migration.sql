-- CreateTable
CREATE TABLE "RecentSearch" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "fromCode" TEXT NOT NULL,
    "toCode" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "classCode" "CoachClass" NOT NULL,
    "searchedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RecentSearch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RecentSearch_userId_fromCode_toCode_key" ON "RecentSearch"("userId", "fromCode", "toCode");

-- AddForeignKey
ALTER TABLE "RecentSearch" ADD CONSTRAINT "RecentSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecentSearch" ADD CONSTRAINT "RecentSearch_fromCode_fkey" FOREIGN KEY ("fromCode") REFERENCES "Station"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecentSearch" ADD CONSTRAINT "RecentSearch_toCode_fkey" FOREIGN KEY ("toCode") REFERENCES "Station"("code") ON DELETE CASCADE ON UPDATE CASCADE;
