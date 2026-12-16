/**
 * @param {object} services
 * @param {ReturnType<import('../services/booking.service').createBookingService>} services.bookingService
 * @param {ReturnType<import('../services/feedback.service').createFeedbackService>} services.feedbackService
 * @param {ReturnType<import('../services/payment.service').createPaymentService>} services.paymentService
 * @param {ReturnType<import('../services/refund.service').createRefundService>} services.refundService
 */
function createBookingController({
  bookingService,
  feedbackService,
  paymentService,
  refundService,
}) {
  return {
    async hold(req, res) {
      const booking = await bookingService.hold(req.user.id, req.body);
      res.status(201).json({ booking });
    },

    async holdStanding(req, res) {
      const booking = await bookingService.hold(req.user.id, {
        ...req.body,
        isStanding: true,
      });
      res.status(201).json({ booking });
    },

    async list(req, res) {
      res.status(200).json(await bookingService.list(req.user.id));
    },

    async listPast(req, res) {
      const after = Number(req.query.after);
      res.status(200).json(await bookingService.listPast(req.user.id, after));
    },

    async get(req, res) {
      const id = Number(req.params.id);
      const booking = await bookingService.get(req.user.id, id);
      res.status(200).json({ booking });
    },

    async startPayment(req, res) {
      const id = Number(req.params.id);
      const paymentUrl = await paymentService.start(req.user.id, id, {
        idempotencyKey: req.get('Idempotency-Key'),
        provider: req.body.provider,
        ip: req.ip,
      });
      const booking = await bookingService.get(req.user.id, id);
      res.status(201).json({ paymentUrl, booking });
    },

    async release(req, res) {
      const id = Number(req.params.id);
      const booking = await bookingService.release(req.user.id, id);
      res.status(200).json({ booking });
    },

    async requestCancelCode(req, res) {
      await refundService.requestCode(req.user.id, Number(req.params.id));
      res.status(204).end();
    },

    async cancel(req, res) {
      const id = Number(req.params.id);
      await refundService.cancel(req.user.id, id, req.body);
      const booking = await bookingService.get(req.user.id, id);
      res.status(200).json({ booking });
    },

    async sendFeedback(req, res) {
      const id = Number(req.params.id);
      await feedbackService.submit(req.user.id, id, req.body);
      const booking = await bookingService.get(req.user.id, id);
      res.status(201).json({ booking });
    },
  };
}

module.exports = { createBookingController };
