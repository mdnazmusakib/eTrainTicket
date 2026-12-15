const { z } = require('zod');

const { registerSchema } = require('../validators/auth.validator');

/** Empty lines of .env.example count as missing. */
const optionalText = z.string().trim().default('');

/**
 * WHY only a sandbox: this is a learning project, and real money must never move.
 * The live addresses do not start with "sandbox".
 */
const sandboxUrl = z
  .url({ protocol: /^https$/ })
  .refine((url) => new URL(url).hostname.startsWith('sandbox.'));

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
  // Only the address, without a path.
  WEBSITE_URL: z
    .url({ protocol: /^https?$/ })
    .transform((url) => new URL(url).origin)
    .default('http://localhost:5173'),
  SSLCOMMERZ_URL: sandboxUrl.default('https://sandbox.sslcommerz.com'),
  SSLCOMMERZ_STORE_ID: optionalText,
  SSLCOMMERZ_STORE_PASSWORD: optionalText,
  SHURJOPAY_URL: sandboxUrl.default('https://sandbox.shurjopayment.com'),
  SHURJOPAY_USERNAME: optionalText,
  SHURJOPAY_PASSWORD: optionalText,
  // The first letters of the payment numbers of shurjoPay.
  SHURJOPAY_PREFIX: optionalText.pipe(z.string().regex(/^[A-Za-z0-9]{0,5}$/)),
});

/** All of these, or none: a company without settings is not offered. */
const COMPANIES = [
  ['SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD'],
  ['SHURJOPAY_USERNAME', 'SHURJOPAY_PASSWORD', 'SHURJOPAY_PREFIX'],
];

/** A forgotten line must stop the server, and not silently hide a company. */
const checkedServerSchema = serverSchema.superRefine((settings, context) => {
  for (const names of COMPANIES) {
    const missing = names.filter((name) => !settings[name]);

    if (missing.length < names.length) {
      for (const name of missing) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'is missing',
        });
      }
    }
  }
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
 * @returns {{ port: number, databaseUrl: string, jwtSecret: string, redisUrl: string, smtp: { host: string, port: number, user: string, password: string }, payment: { websiteUrl: string, sslcommerz: { baseUrl: string, storeId: string, storePassword: string } | null, shurjopay: { baseUrl: string, username: string, password: string, prefix: string } | null } }}
 * @throws {Error} with the names of the wrong settings
 */
function readServerSettings(env) {
  const settings = readSettings(checkedServerSchema, env);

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
    payment: {
      websiteUrl: settings.WEBSITE_URL,
      sslcommerz: settings.SSLCOMMERZ_STORE_ID
        ? {
            baseUrl: settings.SSLCOMMERZ_URL,
            storeId: settings.SSLCOMMERZ_STORE_ID,
            storePassword: settings.SSLCOMMERZ_STORE_PASSWORD,
          }
        : null,
      shurjopay: settings.SHURJOPAY_USERNAME
        ? {
            baseUrl: settings.SHURJOPAY_URL,
            username: settings.SHURJOPAY_USERNAME,
            password: settings.SHURJOPAY_PASSWORD,
            prefix: settings.SHURJOPAY_PREFIX,
          }
        : null,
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
