const { hashPassword } = require('../lib/password');
const userRepository = require('../repositories/user.repository');

/**
 * Creates the built-in admin when there is none (R1.5).
 *
 * WHY an existing admin is not changed: running the seed again must never
 * replace a password that the admin changed in the app.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {{ name: string, email: string, phone: string, nid: string, password: string }} admin
 * @returns {Promise<boolean>} true when the admin was created now
 */
async function seedAdmin(prisma, { password, ...admin }) {
  if (await userRepository.hasAdmin(prisma)) {
    return false;
  }

  await userRepository.createUser(prisma, {
    ...admin,
    passwordHash: await hashPassword(password),
    role: 'ADMIN',
    isVerified: true,
  });

  return true;
}

module.exports = { seedAdmin };
