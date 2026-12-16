/**
 * @param {{ extraCoachService: ReturnType<import('../services/extraCoach.service').createExtraCoachService> }} services
 */
function createOrganizerController({ extraCoachService }) {
  return {
    async listExtraCoaches(req, res) {
      res.status(200).json({ plans: await extraCoachService.list() });
    },

    async addExtraCoaches(req, res) {
      const { class: classCode, ...input } = req.body;
      await extraCoachService.add({ ...input, classCode });
      res.status(201).json({ plans: await extraCoachService.list() });
    },

    async removeExtraCoaches(req, res) {
      const result = await extraCoachService.remove(Number(req.params.id));
      res
        .status(200)
        .json({ ...result, plans: await extraCoachService.list() });
    },
  };
}

module.exports = { createOrganizerController };
