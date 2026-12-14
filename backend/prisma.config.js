const { defineConfig } = require('prisma/config');

const { loadEnv } = require('./src/config/loadEnv');

// WHY here: Prisma 7 does not read .env by itself.
loadEnv();

module.exports = defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node prisma/seed.js',
  },
  // "prisma generate" works without an address; commands that connect need it.
  datasource: { url: process.env.DATABASE_URL },
});
