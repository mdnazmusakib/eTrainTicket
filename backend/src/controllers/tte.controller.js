/**
 * @param {object} services
 * @param {ReturnType<import('../services/tte.service').createTteService>} services.tteService
 */
function createTteController({ tteService }) {
  const getTripId = (req) => Number(req.params.tripId);

  return {
    async listTrips(req, res) {
      res.status(200).json({ trips: await tteService.listTrips() });
    },

    async getTrip(req, res) {
      res.status(200).json({ trip: await tteService.getTrip(getTripId(req)) });
    },

    async getCoach(req, res) {
      const coach = await tteService.getCoach(
        getTripId(req),
        Number(req.params.coachId),
      );
      res.status(200).json({ coach });
    },

    async arrive(req, res) {
      const tripId = getTripId(req);
      await tteService.arrive(tripId, req.body.stopIndex);
      res.status(200).json({ trip: await tteService.getTrip(tripId) });
    },

    async findTicket(req, res) {
      const ticket = await tteService.findTicket(getTripId(req), req.body.pnr);
      res.status(200).json({ ticket });
    },

    async sellUpgrade(req, res) {
      const upgrade = await tteService.sellUpgrade(
        req.user.id,
        getTripId(req),
        req.body.bookingId,
      );
      res.status(201).json({ upgrade });
    },

    async listCash(req, res) {
      res.status(200).json(await tteService.listCash(req.user.id));
    },
  };
}

module.exports = { createTteController };
