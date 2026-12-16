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

    async listFreeSeats(req, res) {
      const seats = await tteService.listFreeSeats(
        getTripId(req),
        Number(req.params.bookingId),
      );
      res.status(200).json({ seats });
    },

    async findTickets(req, res) {
      const tickets = await tteService.findTickets(getTripId(req), req.body);
      res.status(200).json({ tickets });
    },

    async sellUpgrade(req, res) {
      const upgrade = await tteService.sellUpgrade(
        req.user.id,
        getTripId(req),
        req.body,
      );
      res.status(201).json({ upgrade });
    },

    async listCash(req, res) {
      res.status(200).json(await tteService.listCash(req.user.id));
    },
  };
}

module.exports = { createTteController };
