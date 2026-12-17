// Task 21 (P6 part 1), 2026-12-15. Study snapshot: not maintained, not imported by
// the app. It replaces backend/src/services/emailOutbox.service.js only for learning.
const { describeBooking } = require('../domain/bookingDetails');
const { ticketEmail } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');

function createEmailOutboxService({ prisma, mailer, websiteUrl, now }) {
  async function sendDue() {
    // 1. Which emails wait?
    const emails = await prisma.emailOutbox.findMany({
      where: { status: 'PENDING', sendAfter: { lte: now() } },
    });

    for (const email of emails) {
      // 2. Read the booking, and write the text.
      const booking = await bookingRepository.findById(prisma, email.bookingId);
      const message = ticketEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        pnr: booking.pnr,
        ticketUrl: `${websiteUrl}/bookings/${booking.id}/ticket`,
      });

      // 3. Send it, and remember that it is done.
      await mailer.send({ to: email.toEmail, ...message });
      await prisma.emailOutbox.update({
        where: { id: email.id },
        data: { status: 'SENT', sentAt: now(), attempts: 1 },
      });
    }
  }

  return { sendDue };
}

module.exports = { createEmailOutboxService };
