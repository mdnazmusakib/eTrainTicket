/**
 * @param {{ tripCancellationService: ReturnType<import('../services/tripCancellation.service').createTripCancellationService> }} services
 */
function createStaffTripController({ tripCancellationService }) {
  return {
    async findTrip(req, res) {
      const { date, train } = req.query;
      const trip = await tripCancellationService.findTrip({
        date,
        trainNumber: Number(train),
      });
      res.status(200).json({ trip });
    },

    async cancelTrip(req, res) {
      const trip = await tripCancellationService.cancelTrip(
        req.user.id,
        Number(req.params.id),
        req.body.reason,
      );
      res.status(200).json({ trip });
    },
  };
}

module.exports = { createStaffTripController };
