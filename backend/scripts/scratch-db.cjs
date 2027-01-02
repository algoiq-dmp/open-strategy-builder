// Creates or drops a scratch database for the Sprint 21 integration suite.
//
//   node scripts/scratch-db.cjs create kuber_alpha_s21_test
//   node scripts/scratch-db.cjs drop   kuber_alpha_s21_test
//
// Then:
//   $env:DATABASE_URL="postgresql://vyuh@127.0.0.1:8032/kuber_alpha_s21_test?schema=public"
//   npx prisma db push --skip-generate
//   $env:TEST_DATABASE_URL="postgresql://vyuh@127.0.0.1:8032/kuber_alpha_s21_test?schema=public&connection_limit=25"
//   npx vitest run src/__tests__/domain-foundation.integration.spec.ts
const { PrismaClient } = require('@prisma/client');

const [action, dbName] = process.argv.slice(2);

if (!['create', 'drop'].includes(action) || !dbName || !/^[a-z0-9_]+$/.test(dbName)) {
  console.error('usage: node scripts/scratch-db.cjs <create|drop> <lowercase_db_name>');
  process.exit(1);
}

const adminUrl =
  process.env.ADMIN_DATABASE_URL ||
  'postgresql://vyuh@127.0.0.1:8032/postgres?schema=public';

(async () => {
  const prisma = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  try {
    const existing = await prisma.$queryRawUnsafe(
      `SELECT datname FROM pg_database WHERE datname = $1`,
      dbName,
    );

    if (action === 'create') {
      if (existing.length > 0) {
        console.log(`database ${dbName} already exists`);
      } else {
        await prisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
        console.log(`created database ${dbName}`);
      }
    } else {
      if (existing.length === 0) {
        console.log(`database ${dbName} does not exist`);
      } else {
        // Terminate leftover connections so the drop cannot be blocked.
        await prisma.$executeRawUnsafe(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
           WHERE datname = $1 AND pid <> pg_backend_pid()`,
          dbName,
        );
        await prisma.$executeRawUnsafe(`DROP DATABASE "${dbName}"`);
        console.log(`dropped database ${dbName}`);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
