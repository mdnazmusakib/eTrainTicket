/**
 * WHY so little detail in both answers: these addresses are public, so they must
 * not show versions of programs, errors or settings.
 *
 * @param {{ healthService: ReturnType<import('../services/health.service').createHealthService>, commit: string | null }} needs commit = the version of our own code
 */
function createHealthController({ healthService, commit }) {
  return {
    /**
     * Is the server running? WHY without the database: the hosting company
     * restarts a server that does not answer here, and a restart does not repair
     * a database.
     */
    getHealth(req, res) {
      res.status(200).json({ status: 'ok' });
    },

    /** Can it do its work? */
    async getReady(req, res) {
      const isReady = await healthService.isReady();
      // The deployment waits until the new version answers here. It is no secret:
      // our code is public.
      if (commit) {
        res.set('X-Commit', commit);
      }
      res
        .status(isReady ? 200 : 503)
        .json({ status: isReady ? 'ready' : 'not ready' });
    },
  };
}

module.exports = { createHealthController };
