/**
 * @param {ReturnType<import('../services/admin.service').createAdminService>} adminService
 */
function createAdminController(adminService) {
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
  };
}

module.exports = { createAdminController };
