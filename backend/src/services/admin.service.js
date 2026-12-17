const {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} = require('../lib/errors');
const { maskEmail } = require('../domain/bookingDetails');
const userRepository = require('../repositories/user.repository');

/** The first letter is enough to see that it is the right person (DB5). */
const hideEmail = (user) => ({ ...user, email: maskEmail(user.email) });

/**
 * Creates the service for the admin (R1.6).
 *
 * @param {{ prisma: import('@prisma/client').PrismaClient }} needs
 */
function createAdminService({ prisma }) {
  /**
   * @param {string} phone the whole number
   * @throws {NotFoundError}
   */
  async function findUserByPhone(phone) {
    const user = await userRepository.findUserByPhone(prisma, phone);
    if (!user) {
      throw new NotFoundError('No user has this phone number.');
    }

    return hideEmail(user);
  }

  /**
   * @param {number} userId
   * @param {'USER' | 'ORGANIZER' | 'COUNTER_STAFF' | 'TTE'} role
   * @throws {NotFoundError}
   * @throws {ForbiddenError} for the admin's own role
   * @throws {ConflictError} for a staff role without a verified email
   */
  async function changeRole(userId, role) {
    const user = await userRepository.findUser(prisma, userId);
    if (!user) {
      throw new NotFoundError('This user does not exist.');
    }
    // There is one admin. Without this rule, they could lock themselves out.
    if (user.role === 'ADMIN') {
      throw new ForbiddenError(
        'ADMIN_ROLE_IS_FIXED',
        'The role of the admin cannot change.',
      );
    }
    if (role !== 'USER' && !user.isVerified) {
      throw new ConflictError(
        'EMAIL_NOT_VERIFIED',
        'This user must verify the email first.',
      );
    }

    return hideEmail(await userRepository.updateUser(prisma, userId, { role }));
  }

  return { changeRole, findUserByPhone };
}

module.exports = { createAdminService };
