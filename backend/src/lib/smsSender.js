const smsLogRepository = require('../repositories/smsLog.repository');

/**
 * Creates the simulated SMS sender (BR-01). It saves the message instead of
 * sending it. A real SMS company could replace it: only "send" must stay.
 *
 * @param {{ prisma: import('@prisma/client').PrismaClient, now: () => Date }} needs
 */
function createSmsSender({ prisma, now }) {
  return {
    /** @param {{ userId: number, phone: string, text: string }} sms */
    async send({ userId, phone, text }) {
      await smsLogRepository.insertSms(prisma, {
        userId,
        phone,
        text,
        createdAt: now(),
      });
    },
  };
}

module.exports = { createSmsSender };
