/**
 * @param {object} services
 * @param {ReturnType<import('../services/counter.service').createCounterService>} services.counterService
 * @param {ReturnType<import('../services/counterRefund.service').createCounterRefundService>} services.counterRefundService
 * @param {ReturnType<import('../services/seatMap.service').createSeatMapService>} services.seatMapService
 * @param {ReturnType<import('../services/tripSearch.service').createTripSearchService>} services.tripSearchService
 */
function createCounterController({
  counterService,
  counterRefundService,
  seatMapService,
  tripSearchService,
}) {
  return {
    async searchTrips(req, res) {
      const trips = await tripSearchService.search(req.query, 'COUNTER');
      res.status(200).json({ trips });
    },

    async getSeatMap(req, res) {
      const { xtra, ...query } = req.query;
      // null: the staff member sells for somebody else.
      const seatMap = await seatMapService.getSeatMap(null, {
        ...query,
        isExtra: xtra === 'true',
        tripId: Number(req.params.tripId),
      });
      res.status(200).json({ seatMap });
    },

    async sell(req, res) {
      const { name, phone, nid, ...choice } = req.body;
      const booking = await counterService.sell(req.user.id, choice, {
        name,
        phone,
        nid,
      });
      res.status(201).json({ booking });
    },

    async sellStanding(req, res) {
      const { name, phone, nid, ...journey } = req.body;
      const booking = await counterService.sell(
        req.user.id,
        { ...journey, isStanding: true },
        { name, phone, nid },
      );
      res.status(201).json({ booking });
    },

    async listToday(req, res) {
      res.status(200).json(await counterService.listToday(req.user.id));
    },

    async getSale(req, res) {
      const booking = await counterService.getSale(
        req.user.id,
        Number(req.params.id),
      );
      res.status(200).json({ booking });
    },

    async findTicket(req, res) {
      res
        .status(200)
        .json({ booking: await counterRefundService.find(req.body) });
    },

    async cancelTicket(req, res) {
      const booking = await counterRefundService.cancel(req.user.id, req.body);
      res.status(200).json({ booking });
    },

    async payRefund(req, res) {
      const booking = await counterRefundService.payWaiting(
        req.user.id,
        req.body,
      );
      res.status(200).json({ booking });
    },
  };
}

module.exports = { createCounterController };
