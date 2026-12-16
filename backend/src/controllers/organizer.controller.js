/**
 * @param {object} services
 * @param {ReturnType<import('../services/extraCoach.service').createExtraCoachService>} services.extraCoachService
 * @param {ReturnType<import('../services/holidayTrain.service').createHolidayTrainService>} services.holidayTrainService
 */
function createOrganizerController({ extraCoachService, holidayTrainService }) {
  return {
    async listExtraCoaches(req, res) {
      res.status(200).json({ plans: await extraCoachService.list() });
    },

    async addExtraCoaches(req, res) {
      const { class: classCode, ...input } = req.body;
      await extraCoachService.add({ ...input, classCode });
      res.status(201).json({ plans: await extraCoachService.list() });
    },

    async removeExtraCoaches(req, res) {
      const result = await extraCoachService.remove(Number(req.params.id));
      res
        .status(200)
        .json({ ...result, plans: await extraCoachService.list() });
    },

    async listHolidayTrains(req, res) {
      res.status(200).json({ trains: await holidayTrainService.list() });
    },

    async previewHolidayTrain(req, res) {
      // The address has only texts. The schema has checked them.
      const { copyFrom, startTime, stations } = req.query;
      res.status(200).json(
        await holidayTrainService.preview({
          copyFrom: Number(copyFrom),
          startTime,
          stationCodes: stations.split(','),
        }),
      );
    },

    async addHolidayTrain(req, res) {
      const { stations, coaches, ...input } = req.body;
      const number = await holidayTrainService.add({
        ...input,
        stationCodes: stations,
        coaches: Object.entries(coaches)
          .filter(([, count]) => count > 0)
          .map(([classCode, count]) => ({ classCode, count })),
      });
      res
        .status(201)
        .json({ number, trains: await holidayTrainService.list() });
    },

    async removeHolidayTrain(req, res) {
      const result = await holidayTrainService.remove(
        Number(req.params.number),
      );
      res
        .status(200)
        .json({ ...result, trains: await holidayTrainService.list() });
    },
  };
}

module.exports = { createOrganizerController };
