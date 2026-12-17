// P2 subtask 2: verification and rate limits (2026-12-14).
// Study snapshot, not maintained, not imported by the app.
// It was src/services/verification.service.js. It has known security bugs: see ../explanation.md.

const crypto = require('node:crypto');

const { RATE_LIMITS } = require('../config/business');
const { ConflictError, WrongCodeError } = require('../lib/errors');

function hashCode(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function createVerificationService({ prisma, now, mailer, rateLimiter }) {
  async function sendCode(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user.isVerified) {
      throw new ConflictError('ALREADY_VERIFIED', 'Already verified.');
    }
    await rateLimiter.hit(RATE_LIMITS.CODE_EMAIL, 'user:' + userId);

    const code = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
    await prisma.otpCode.deleteMany({ where: { userId: userId } });
    await prisma.otpCode.create({
      data: {
        userId: userId,
        purpose: 'VERIFY_EMAIL',
        codeHash: hashCode(code),
        expiresAt: new Date(now().getTime() + 10 * 60 * 1000),
      },
    });

    await mailer.send({
      to: user.email,
      subject: 'Your code',
      text: 'Your code is ' + code,
    });
  }

  async function verifyEmail(userId, code) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user.isVerified) {
      throw new ConflictError('ALREADY_VERIFIED', 'Already verified.');
    }

    const saved = await prisma.otpCode.findFirst({ where: { userId: userId } });
    if (!saved || saved.expiresAt <= now() || saved.attempts >= 5) {
      throw new WrongCodeError();
    }
    if (saved.codeHash !== hashCode(code)) {
      await prisma.otpCode.update({
        where: { id: saved.id },
        data: { attempts: saved.attempts + 1 },
      });
      throw new WrongCodeError();
    }

    await prisma.user.update({
      where: { id: userId },
      data: { isVerified: true },
    });
    await prisma.otpCode.delete({ where: { id: saved.id } });
  }

  return { sendCode, verifyEmail };
}

module.exports = { createVerificationService };
