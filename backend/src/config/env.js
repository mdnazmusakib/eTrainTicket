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
  // Hosting companies set it to "production".
  NODE_ENV: optionalText,
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  // A short secret can be guessed by trying, and then anyone can make tokens.
  JWT_SECRET: z.string().min(32),
  REDIS_URL: z.string().regex(/^rediss?:\/\//),
  // Only between Vercel and this server (see middleware/clientIp.js).
  ORIGIN_SECRET: optionalText,
  // Render writes the ID of the Git commit here.
  RENDER_GIT_COMMIT: optionalText,
  // WHY only this one: Ethereal never delivers an email to a real person.
  SMTP_HOST: optionalText.pipe(z.enum(['', 'smtp.ethereal.email'])),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: optionalText,
  SMTP_PASSWORD: optionalText,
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

/** All settings of a line, or none. Without them, the app works without it. */
const GROUPS = [
  ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'],
  ['SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD'],
  ['SHURJOPAY_USERNAME', 'SHURJOPAY_PASSWORD', 'SHURJOPAY_PREFIX'],
];

/**
 * What must also be true online. Each of these is fine on a PC, so without this
 * check the online server would start, and only some things would not work.
 */
const ONLINE_CHECKS = {
  WEBSITE_URL: (value) => value.startsWith('https://'),
  // The second "s" means encrypted.
  REDIS_URL: (value) => value.startsWith('rediss://'),
  ORIGIN_SECRET: (value) => value.length >= 32,
};

const isOnline = ({ NODE_ENV }) => NODE_ENV === 'production';

/** A forgotten line must stop the server, and not silently hide a company. */
const checkedServerSchema = serverSchema.superRefine((settings, context) => {
  const refuse = (name) =>
    context.addIssue({ code: 'custom', path: [name], message: 'is wrong' });

  for (const names of GROUPS) {
    const missing = names.filter((name) => !settings[name]);

    if (missing.length < names.length) {
      missing.forEach(refuse);
    }
  }

  if (isOnline(settings)) {
    for (const [name, isGood] of Object.entries(ONLINE_CHECKS)) {
      if (!isGood(settings[name])) {
        refuse(name);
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
 * @returns {{ isProduction: boolean, port: number, databaseUrl: string, jwtSecret: string, originSecret: string | null, commit: string | null, redisUrl: string, smtp: { host: string, port: number, user: string, password: string } | null, payment: { websiteUrl: string, sslcommerz: { baseUrl: string, storeId: string, storePassword: string } | null, shurjopay: { baseUrl: string, username: string, password: string, prefix: string } | null } }}
 * @throws {Error} with the names of the wrong settings
 */
function readServerSettings(env) {
  const settings = readSettings(checkedServerSchema, env);
  const isProduction = isOnline(settings);

  return {
    isProduction,
    port: settings.PORT,
    databaseUrl: settings.DATABASE_URL,
    jwtSecret: settings.JWT_SECRET,
    originSecret: settings.ORIGIN_SECRET || null,
    commit: settings.RENDER_GIT_COMMIT || null,
    redisUrl: settings.REDIS_URL,
    // Render blocks the email ports, so every email would wait and then fail.
    smtp:
      settings.SMTP_HOST && !isProduction
        ? {
            host: settings.SMTP_HOST,
            port: settings.SMTP_PORT,
            user: settings.SMTP_USER,
            password: settings.SMTP_PASSWORD,
          }
        : null,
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
