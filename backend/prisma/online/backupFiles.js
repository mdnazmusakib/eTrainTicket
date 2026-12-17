const fs = require('node:fs');
const path = require('node:path');

const { toServiceDate } = require('../../src/domain/serviceDate');

/** For 14 days (Sakib, 2026-12-17). */
const BACKUPS_TO_KEEP = 14;

const NAME = /^etrain-online-\d{4}-\d{2}-\d{2}\.dump$/;

/** @param {Date} now @returns {string} one name for each day in Bangladesh */
function toBackupName(now) {
  return `etrain-online-${toServiceDate(now).toISOString().slice(0, 10)}.dump`;
}

/**
 * All our backups, the oldest first. Other files in the folder do not count, so we
 * never delete them.
 *
 * @param {string[]} names
 */
function chooseBackups(names) {
  return names.filter((name) => NAME.test(name)).sort();
}

/**
 * WHY the newest 14 files, and not "younger than 14 days": after a long holiday
 * with the PC off, all backups would be old, and the rule would delete them all.
 *
 * @param {string[]} names
 * @returns {string[]} the ones to delete
 */
function chooseOldBackups(names) {
  return chooseBackups(names).slice(0, -BACKUPS_TO_KEEP);
}

/**
 * Makes the folder. WHY never inside the project: the backups have personal data,
 * and the project is public on GitHub.
 *
 * @param {string} folder
 */
function prepareFolder(folder) {
  const project = path.join(__dirname, '..', '..', '..');
  const fromProject = path.relative(project, path.resolve(folder));
  const isOutside =
    fromProject.startsWith('..') || path.isAbsolute(fromProject);
  if (!isOutside) {
    throw new Error('The backup folder must be outside of the project.');
  }
  fs.mkdirSync(folder, { recursive: true });
}

module.exports = {
  BACKUPS_TO_KEEP,
  chooseBackups,
  chooseOldBackups,
  prepareFolder,
  toBackupName,
};
