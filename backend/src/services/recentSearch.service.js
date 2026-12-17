const { RECENT_SEARCHES } = require('../config/business');
const recentSearchRepository = require('../repositories/recentSearch.repository');

/**
 * Creates the service for the last searches of logged-in users (R18.3, BR-35).
 * Guests have none, because the search needs a login.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./trainInfo.service').createTrainInfoService>} needs.trainInfoService
 * @param {() => Date} needs.now
 */
function createRecentSearchService({ prisma, trainInfoService, now }) {
  /** @param {number} userId */
  async function list(userId) {
    const searches = await recentSearchRepository.findNewestSearches(
      prisma,
      userId,
      RECENT_SEARCHES,
    );

    return searches.map(({ from, to, date, classCode }) => ({
      from,
      to,
      date: date.toISOString().slice(0, 10),
      class: classCode,
    }));
  }

  /**
   * @param {number} userId
   * @param {{ from: string, to: string, date: string, class: string }} search
   * @throws {import('../lib/errors').ValidationError} for an unknown station
   */
  async function save(userId, { from, to, date, class: classCode }) {
    await trainInfoService.checkStations({ from, to });

    const search = { from, to, date: new Date(`${date}T00:00:00Z`), classCode };
    await prisma.$transaction(async (tx) => {
      await recentSearchRepository.saveSearch(tx, userId, search, now());
      await recentSearchRepository.deleteOldSearches(
        tx,
        userId,
        RECENT_SEARCHES,
      );
    });
  }

  return { list, save };
}

module.exports = { createRecentSearchService };
