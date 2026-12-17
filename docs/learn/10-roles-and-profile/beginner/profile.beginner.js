// P2 subtask 3: roles, profile and password (2026-12-14).
// Study snapshot, not maintained, not imported by the app.
// It was src/services/profile.service.js. It has known security bugs: see ../explanation.md.

const { ConflictError, WrongPasswordError } = require('../lib/errors');
const { changeEmail, codeEmail, codeSms } = require('../lib/messages');
const { hashPassword, isCorrectPassword } = require('../lib/password');

function createProfileService({
  prisma,
  mailer,
  smsSender,
  oneTimeCodeService,
  authService,
}) {
  async function checkPassword(userId, password) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const isCorrect = await isCorrectPassword(password, user.passwordHash);
    if (!isCorrect) {
      throw new WrongPasswordError();
    }
    return user;
  }

  async function changeName(userId, name) {
    await prisma.user.update({ where: { id: userId }, data: { name: name } });
    return authService.getUser(userId);
  }

  async function requestEmailChange(userId, input) {
    const user = await checkPassword(userId, input.currentPassword);
    const other = await prisma.user.findUnique({
      where: { email: input.email },
    });
    if (other) {
      throw new ConflictError('ALREADY_REGISTERED', 'Already registered.');
    }
    await oneTimeCodeService.send({
      userId: userId,
      purpose: 'CHANGE_EMAIL',
      newValue: input.email,
      deliver: async (code) => {
        const mail = codeEmail({ name: user.name, code: code });
        await mailer.send({ to: input.email, ...mail });
      },
    });
  }

  async function confirmEmailChange(userId, code) {
    const user = await authService.getUser(userId);
    await oneTimeCodeService.use(
      { userId: userId, purpose: 'CHANGE_EMAIL', code: code },
      async (tx, newEmail) => {
        await tx.user.update({
          where: { id: userId },
          data: { email: newEmail, isVerified: true },
        });
      },
    );
    const mail = changeEmail({ name: user.name, what: 'email address' });
    await mailer.send({ to: user.email, ...mail });
    return authService.getUser(userId);
  }

  async function requestPhoneChange(userId, input) {
    await checkPassword(userId, input.currentPassword);
    const other = await prisma.user.findUnique({
      where: { phone: input.phone },
    });
    if (other) {
      throw new ConflictError('ALREADY_REGISTERED', 'Already registered.');
    }
    await oneTimeCodeService.send({
      userId: userId,
      purpose: 'CHANGE_PHONE',
      newValue: input.phone,
      deliver: async (code) => {
        const text = codeSms({ code: code });
        await smsSender.send({ userId, phone: input.phone, text: text });
      },
    });
  }

  async function confirmPhoneChange(userId, code) {
    const user = await authService.getUser(userId);
    await oneTimeCodeService.use(
      { userId: userId, purpose: 'CHANGE_PHONE', code: code },
      async (tx, newPhone) => {
        await tx.user.update({
          where: { id: userId },
          data: { phone: newPhone },
        });
      },
    );
    const mail = changeEmail({ name: user.name, what: 'phone number' });
    await mailer.send({ to: user.email, ...mail });
    return authService.getUser(userId);
  }

  async function changePassword(userId, input) {
    const user = await checkPassword(userId, input.currentPassword);
    const passwordHash = await hashPassword(input.newPassword);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: passwordHash },
    });
    await prisma.refreshToken.updateMany({
      where: { userId: userId },
      data: { revokedAt: new Date() },
    });
    const mail = changeEmail({ name: user.name, what: 'password' });
    await mailer.send({ to: user.email, ...mail });
    return authService.login({
      phone: user.phone,
      password: input.newPassword,
    });
  }

  async function listSms(userId) {
    return prisma.smsLog.findMany({
      where: { userId: userId },
      orderBy: { id: 'desc' },
    });
  }

  return {
    changeName,
    changePassword,
    confirmEmailChange,
    confirmPhoneChange,
    listSms,
    requestEmailChange,
    requestPhoneChange,
  };
}

module.exports = { createProfileService };
