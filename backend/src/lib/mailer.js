const nodemailer = require('nodemailer');

const { logger } = require('./logger');

/**
 * @typedef {object} Mailer
 * @property {(mail: { to: string, subject: string, text: string }) => Promise<void>} send
 */

/**
 * Creates the mailer for Ethereal, the fake mailbox for development. It never
 * delivers an email, but it shows how an email looks in a real mail program.
 *
 * @param {{ host: string, port: number, user: string, password: string }} smtp
 * @returns {Mailer}
 */
function createMailer({ host, port, user, password }) {
  const transport = nodemailer.createTransport({
    host,
    port,
    // Port 465 is encrypted from the start. Other ports must switch to
    // encryption before the password is sent.
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass: password },
    // The user waits for this, so do not wait long for a broken mail server.
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
  });

  return {
    async send(mail) {
      const info = await transport.sendMail({
        from: { name: 'eTrainTicket (learning project)', address: user },
        ...mail,
      });

      // Only Ethereal, the fake inbox for development, has such a link.
      const link = nodemailer.getTestMessageUrl(info);
      if (link) {
        logger.info(`Open the email: ${link}`);
      }
    },
  };
}

/**
 * Sends nothing. WHY this is enough: emailSender.js saves every email, and the
 * user reads it on the page /email. The app never sends real emails (Sakib,
 * 2026-12-16). A mail company can still be added here later.
 *
 * @returns {Mailer}
 */
function createDemoMailer() {
  return { send: async () => {} };
}

module.exports = { createDemoMailer, createMailer };
