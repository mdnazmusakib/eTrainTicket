/**
 * @param {ReturnType<import('../services/booking.service').createBookingService>} bookingService
 */
function createBookingController(bookingService) {
  return {
    async hold(req, res) {
      const booking = await bookingService.hold(req.user.id, req.body);
      res.status(201).json({ booking });
    },

    async list(req, res) {
      res.status(200).json(await bookingService.list(req.user.id));
    },

    async get(req, res) {
      const id = Number(req.params.id);
      const booking = await bookingService.get(req.user.id, id);
      res.status(200).json({ booking });
    },

    async startPayment(req, res) {
      const id = Number(req.params.id);
      const booking = await bookingService.startPayment(req.user.id, id);
      res.status(200).json({ booking });
    },

    async release(req, res) {
      const id = Number(req.params.id);
      const booking = await bookingService.release(req.user.id, id);
      res.status(200).json({ booking });
    },
  };
}

module.exports = { createBookingController };
