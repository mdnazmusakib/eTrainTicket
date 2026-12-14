-- CreateTable
CREATE TABLE "Station" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameBn" TEXT NOT NULL,

    CONSTRAINT "Station_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Train" (
    "id" SERIAL NOT NULL,
    "number" INTEGER NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameBn" TEXT NOT NULL,
    "offDay" INTEGER,
    "isNightComputed" BOOLEAN NOT NULL,
    "isNightOverride" BOOLEAN,
    "isSpecial" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Train_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainStop" (
    "id" SERIAL NOT NULL,
    "trainId" INTEGER NOT NULL,
    "stopIndex" INTEGER NOT NULL,
    "stationId" INTEGER NOT NULL,
    "km" INTEGER NOT NULL,
    "arriveMin" INTEGER,
    "arriveDayOffset" INTEGER,
    "departMin" INTEGER,
    "departDayOffset" INTEGER,

    CONSTRAINT "TrainStop_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Station_code_key" ON "Station"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Train_number_key" ON "Train"("number");

-- CreateIndex
CREATE INDEX "TrainStop_stationId_trainId_idx" ON "TrainStop"("stationId", "trainId");

-- CreateIndex
CREATE UNIQUE INDEX "TrainStop_trainId_stopIndex_key" ON "TrainStop"("trainId", "stopIndex");

-- CreateIndex
CREATE UNIQUE INDEX "TrainStop_trainId_stationId_key" ON "TrainStop"("trainId", "stationId");

-- AddForeignKey
ALTER TABLE "TrainStop" ADD CONSTRAINT "TrainStop_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainStop" ADD CONSTRAINT "TrainStop_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "Station"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
