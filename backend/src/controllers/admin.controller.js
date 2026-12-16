/**
 * @param {object} services
 * @param {ReturnType<import('../services/admin.service').createAdminService>} services.adminService
 * @param {ReturnType<import('../services/feedback.service').createFeedbackService>} services.feedbackService
 */
function createAdminController({ adminService, feedbackService }) {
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
