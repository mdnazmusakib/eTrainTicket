// P2 subtask 1: accounts and login (2026-12-14).
// Study snapshot, not maintained, not imported by the app.
// It was src/routes/auth.routes.js. It has known security bugs: see ../explanation.md.

const crypto = require('node:crypto');

const bcrypt = require('bcrypt');
const express = require('express');
const jwt = require('jsonwebtoken');

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

function sendError(res, status, code, message, details) {
  res.status(status).json({ error: { code, message, details } });
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isVerified: user.isVerified,
  };
}

function createAuthRoutes(prisma, jwtSecret, now) {
  const router = express.Router();

  async function startSession(res, user) {
    const refreshToken = crypto.randomBytes(32).toString('hex');
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(now().getTime() + SEVEN_DAYS),
      },
    });
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: SEVEN_DAYS,
    });

    const seconds = Math.floor(now().getTime() / 1000);
    const accessToken = jwt.sign(
      { sub: String(user.id), iat: seconds },
      jwtSecret,
      { expiresIn: '15m' },
    );
    res.status(200).json({ accessToken, user: toPublicUser(user) });
  }

  router.post('/register', async (req, res) => {
    const body = req.body || {};
    const errors = {};
    if (!body.name || body.name.trim() === '') {
      errors.name = 'is required';
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) {
      errors.email = 'is not valid';
    }
    if (!/^01[3-9]\d{8}$/.test(body.phone)) {
      errors.phone = 'is not valid';
    }
    if (!/^(\d{10}|\d{13}|\d{17})$/.test(body.nid)) {
      errors.nid = 'is not valid';
    }
    if (typeof body.password !== 'string' || body.password.length < 8) {
      errors.password = 'is too short';
    } else if (Buffer.byteLength(body.password) > 72) {
      errors.password = 'is too long';
    }
    if (Object.keys(errors).length > 0) {
      return sendError(res, 400, 'INVALID_INPUT', 'Please check.', errors);
    }

    const email = body.email.toLowerCase();
    for (const [field, value] of [
      ['email', email],
      ['phone', body.phone],
      ['nid', body.nid],
    ]) {
      const existing = await prisma.user.findFirst({
        where: { [field]: value },
      });
      if (existing) {
        return sendError(res, 409, 'ALREADY_REGISTERED', 'Already used.', {
          [field]: 'is already registered',
        });
      }
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: email,
        phone: body.phone,
        nid: body.nid,
        passwordHash: passwordHash,
      },
    });
    res.status(201).json({ user: toPublicUser(user) });
  });

  router.post('/login', async (req, res) => {
    const body = req.body || {};
    if (!body.phone) {
      return sendError(res, 400, 'INVALID_INPUT', 'Please check.', {
        phone: 'is required',
      });
    }
    if (!body.password) {
      return sendError(res, 400, 'INVALID_INPUT', 'Please check.', {
        password: 'is required',
      });
    }

    const user = await prisma.user.findFirst({ where: { phone: body.phone } });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      return sendError(res, 401, 'WRONG_LOGIN', 'Wrong phone or password.');
    }

    await startSession(res, user);
  });

  router.post('/refresh', async (req, res) => {
    const token = req.cookies.refreshToken || '';
    const saved = await prisma.refreshToken.findFirst({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!saved || saved.expiresAt <= now()) {
      return sendError(res, 401, 'NOT_LOGGED_IN', 'Please log in.');
    }
    if (saved.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { userId: saved.userId },
        data: { revokedAt: now() },
      });
      return sendError(res, 401, 'NOT_LOGGED_IN', 'Please log in.');
    }

    await prisma.refreshToken.update({
      where: { id: saved.id },
      data: { revokedAt: now() },
    });
    await startSession(res, saved.user);
  });

  router.post('/logout', async (req, res) => {
    const token = req.cookies.refreshToken || '';
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(token) },
      data: { revokedAt: now() },
    });
    res.clearCookie('refreshToken', { path: '/api/auth' });
    res.status(204).end();
  });

  router.get('/me', async (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.replace('Bearer ', '');
    let payload;
    try {
      payload = jwt.verify(token, jwtSecret, {
        clockTimestamp: Math.floor(now().getTime() / 1000),
      });
    } catch {
      return sendError(res, 401, 'NOT_LOGGED_IN', 'Please log in.');
    }

    const user = await prisma.user.findFirst({
      where: { id: Number(payload.sub) },
    });
    if (!user) {
      return sendError(res, 401, 'NOT_LOGGED_IN', 'Please log in.');
    }
    res.status(200).json({ user: toPublicUser(user) });
  });

  return router;
}

module.exports = { createAuthRoutes };
