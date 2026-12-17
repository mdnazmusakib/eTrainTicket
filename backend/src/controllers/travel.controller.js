const { COACH_CLASSES } = require('../domain/coachClasses');
const { buildCoachGrid, formatPlace } = require('../domain/seatLayouts');

/**
 * @param {object} services
 * @param {ReturnType<import('../services/seatMap.service').createSeatMapService>} services.seatMapService
 * @param {ReturnType<import('../services/trainInfo.service').createTrainInfoService>} services.trainInfoService
 * @param {ReturnType<import('../services/tripSearch.service').createTripSearchService>} services.tripSearchService
 */
function createTravelController({
  seatMapService,
  trainInfoService,
  tripSearchService,
}) {
  return {
    async listStations(req, res) {
      res.status(200).json({ stations: await trainInfoService.listStations() });
    },

    listCoachClasses(req, res) {
      const coachClasses = Object.entries(COACH_CLASSES).map(
        ([code, { displayName, description }]) => ({
          code,
          displayName,
          description,
        }),
      );
      res.status(200).json({ coachClasses });
    },

    /** One empty coach, only to look at. getSeatMap shows the seats of a trip. */
    getSeatLayout(req, res) {
      const { code } = req.params;
      const { seatCount, aisleAfterColumn, gapsAfterRows, rows } =
        buildCoachGrid(code);

      res.status(200).json({
        layout: {
          seatCount,
          aisleAfterColumn,
          gapsAfterRows,
          rows: rows.map((row) =>
            row.map(({ seatNumber }) =>
              seatNumber === null ? null : formatPlace(code, seatNumber),
            ),
          ),
        },
      });
    },

    async listTrains(req, res) {
      res.status(200).json({ trains: await trainInfoService.listTrains() });
    },

    async getTrain(req, res) {
      const number = Number(req.params.number);
      res.status(200).json({ train: await trainInfoService.getTrain(number) });
    },

    async searchTrips(req, res) {
      const trips = await tripSearchService.search(req.query);
      res.status(200).json({ trips });
    },

    async getSeatMap(req, res) {
      const { xtra, ...query } = req.query;
      const seatMap = await seatMapService.getSeatMap(req.user.id, {
        ...query,
        isExtra: xtra === 'true',
        tripId: Number(req.params.tripId),
      });
      res.status(200).json({ seatMap });
    },
  };
}

module.exports = { createTravelController };
