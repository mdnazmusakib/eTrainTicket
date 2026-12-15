/**
 * @param {ReturnType<import('../services/recentSearch.service').createRecentSearchService>} recentSearchService
 */
function createRecentSearchController(recentSearchService) {
  return {
    async list(req, res) {
      const searches = await recentSearchService.list(req.user.id);
      res.status(200).json({ searches });
    },

    async save(req, res) {
      await recentSearchService.save(req.user.id, req.body);
      res.status(204).end();
    },
  };
}

module.exports = { createRecentSearchController };
