// P1 subtask 1: database and reference data (2026-12-14).
// Study snapshot, not maintained, not imported by the app.
// It was src/services/seedReferenceData.service.js and passed the first 12 seed tests.

const { isNightTrain } = require('../domain/nightTrain');
const { parseStopTime } = require('../domain/stopTime');

async function seedReferenceData(prisma, { stations, trains }) {
  const stationIds = {};
  for (const station of stations) {
    const savedStation = await prisma.station.upsert({
      where: { code: station.code },
      create: station,
      update: station,
    });
    stationIds[station.code] = savedStation.id;
  }

  let stopCount = 0;
  for (const train of trains) {
    const stops = [];
    for (const [stopIndex, stop] of train.stops.entries()) {
      const arrive = stop.arrive ? parseStopTime(stop.arrive) : null;
      const depart = stop.depart ? parseStopTime(stop.depart) : null;
      stops.push({
        stopIndex: stopIndex,
        stationId: stationIds[stop.station],
        km: stop.km,
        arriveMin: arrive ? arrive.minutes : null,
        arriveDayOffset: arrive ? arrive.dayOffset : null,
        departMin: depart ? depart.minutes : null,
        departDayOffset: depart ? depart.dayOffset : null,
      });
    }

    const trainData = {
      number: train.number,
      nameEn: train.nameEn,
      nameBn: train.nameBn,
      offDay: train.offDay,
      isNightComputed: isNightTrain(stops),
    };
    const savedTrain = await prisma.train.upsert({
      where: { number: train.number },
      create: trainData,
      update: trainData,
    });

    for (const stop of stops) {
      const stopData = { ...stop, trainId: savedTrain.id };
      await prisma.trainStop.upsert({
        where: {
          trainId_stopIndex: {
            trainId: savedTrain.id,
            stopIndex: stop.stopIndex,
          },
        },
        create: stopData,
        update: stopData,
      });
      stopCount = stopCount + 1;
    }
  }

  return {
    stations: stations.length,
    trains: trains.length,
    stops: stopCount,
  };
}

module.exports = { seedReferenceData };
