const emailLogRepository = require('../repositories/emailLog.repository');

/**
 * Creates the one way to send an email to a user. It also saves the email, so the
 * user can read it on the page /email.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {import('./mailer').Mailer} needs.mailer
 * @param {() => Date} needs.now
 */
function createEmailSender({ prisma, mailer, now }) {
  /**
   * WHY an error is only logged: the email is already out. An error here would
   * make the outbox send it a second time.
   */
  async function save(data) {
    try {
      await emailLogRepository.insertEmail(prisma, {
        ...data,
        createdAt: now(),
      });
    } catch (error) {
      console.error('An email was not saved:', error.code ?? error.name);
    }
  }

  return {
    /**
     * @param {object} email
     * @param {number} email.userId who may read it later
     * @param {string} email.to
     * @param {string} email.subject
     * @param {string} email.text
     * @param {string} [email.savedText] what we save, when the text has a secret
     * @param {boolean} [email.willRetry] true = do not save a failed try
     * @throws the error of the mail server
     */
    async send({
      userId,
      to,
      subject,
      text,
      savedText = text,
      willRetry = false,
    }) {
      const data = { userId, toEmail: to, subject, text: savedText };
      try {
        await mailer.send({ to, subject, text });
      } catch (error) {
        if (!willRetry) {
          await save({ ...data, status: 'FAILED' });
        }
        throw error;
      }
      await save({ ...data, status: 'SENT' });
    },
  };
}

module.exports = { createEmailSender };
