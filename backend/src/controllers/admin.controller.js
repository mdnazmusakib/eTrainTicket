/**
 * @param {object} services
 * @param {ReturnType<import('../services/admin.service').createAdminService>} services.adminService
 * @param {ReturnType<import('../services/feedback.service').createFeedbackService>} services.feedbackService
 * @param {ReturnType<import('../services/tripCancellation.service').createTripCancellationService>} services.tripCancellationService
 */
function createAdminController({
  adminService,
  feedbackService,
  tripCancellationService,
}) {
  return {
    async findUser(req, res) {
      res
        .status(200)
        .json({ user: await adminService.findUserByPhone(req.query.phone) });
    },

    async changeRole(req, res) {
      const userId = Number(req.params.id);
      res
        .status(200)
        .json({ user: await adminService.changeRole(userId, req.body.role) });
    },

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

    async listFeedback(req, res) {
      const { complaints, train, after } = req.query;
      res.status(200).json(
        await feedbackService.list({
          onlyComplaints: complaints === 'true',
          trainNumber: train && Number(train),
          afterId: after && Number(after),
        }),
      );
    },
  };
}

module.exports = { createAdminController };
