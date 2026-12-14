const { z } = require('zod');

const { registerSchema } = require('../validators/auth.validator');

const serverSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  // A short secret can be guessed by trying, and then anyone can make tokens.
  JWT_SECRET: z.string().min(32),
  REDIS_URL: z.string().regex(/^rediss?:\/\//),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.string().min(1),
  SMTP_PASSWORD: z.string().min(1),
});

const { name, email, phone, nid, password } = registerSchema.shape;
const adminSchema = z.object({
  ADMIN_NAME: name,
  ADMIN_EMAIL: email,
  ADMIN_PHONE: phone,
  ADMIN_NID: nid,
  ADMIN_PASSWORD: password,
});

/**
 * WHY stop at the start: a missing setting is then found immediately, not when
 * the first user logs in. The message has only names, because values are secret.
 */
function readSettings(schema, env) {
  const result = schema.safeParse(env);

  if (!result.success) {
    const names = new Set(result.error.issues.map(({ path }) => path[0]));
    throw new Error(
      `These settings are missing or not correct: ${[...names].join(', ')}. See backend/.env.example.`,
    );
  }

  return result.data;
}

/**
 * The settings of the server.
 *
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ port: number, databaseUrl: string, jwtSecret: string, redisUrl: string, smtp: { host: string, port: number, user: string, password: string } }}
 * @throws {Error} with the names of the wrong settings
 */
function readServerSettings(env) {
  const settings = readSettings(serverSchema, env);

  return {
    port: settings.PORT,
    databaseUrl: settings.DATABASE_URL,
    jwtSecret: settings.JWT_SECRET,
    redisUrl: settings.REDIS_URL,
    smtp: {
      host: settings.SMTP_HOST,
      port: settings.SMTP_PORT,
      user: settings.SMTP_USER,
      password: settings.SMTP_PASSWORD,
    },
  };
}

/**
 * The built-in admin (R1.5). Only the seed needs it, so the server can run
 * without knowing the admin's password.
 *
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ name: string, email: string, phone: string, nid: string, password: string }}
 * @throws {Error} with the names of the wrong settings
 */
function readAdminSettings(env) {
  const settings = readSettings(adminSchema, env);

  return {
    name: settings.ADMIN_NAME,
    email: settings.ADMIN_EMAIL,
    phone: settings.ADMIN_PHONE,
    nid: settings.ADMIN_NID,
    password: settings.ADMIN_PASSWORD,
  };
}

module.exports = { readAdminSettings, readServerSettings };
