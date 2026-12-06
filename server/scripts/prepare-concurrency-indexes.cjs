const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function findIndex(indexName) {
  const rows = await prisma.$queryRaw`
    SELECT
      index_class.relname AS "indexName",
      pg_get_indexdef(index_class.oid) AS "definition",
      pg_get_expr(index_data.indpred, index_data.indrelid) AS "predicate",
      index_data.indisvalid AS "isValid",
      index_data.indisready AS "isReady"
    FROM pg_index AS index_data
    JOIN pg_class AS index_class
      ON index_class.oid = index_data.indexrelid
    JOIN pg_class AS table_class
      ON table_class.oid = index_data.indrelid
    JOIN pg_namespace AS table_schema
      ON table_schema.oid = table_class.relnamespace
    WHERE table_schema.nspname = current_schema()
      AND index_class.relname = ${indexName}
  `;
  return rows[0] ?? null;
}

async function ensureIndex({ name, createSql, isCorrect }) {
  const existing = await findIndex(name);
  if (
    existing &&
    (!existing.isValid || !existing.isReady || !isCorrect(existing))
  ) {
    // Invalid CONCURRENTLY builds are left behind by PostgreSQL and must be
    // removed before retrying the creation.
    await prisma.$executeRawUnsafe(
      `DROP INDEX CONCURRENTLY IF EXISTS "${name}"`,
    );
  }

  await prisma.$executeRawUnsafe(createSql);
  const created = await findIndex(name);
  if (
    !created ||
    !created.isValid ||
    !created.isReady ||
    !isCorrect(created)
  ) {
    throw new Error(`Index verification failed: ${name}`);
  }
}

async function main() {
  const [tables] = await prisma.$queryRaw`
    SELECT
      to_regclass('exam_attempts') IS NOT NULL AS "attemptsExist",
      to_regclass('notifications') IS NOT NULL AS "notificationsExist"
  `;

  // A brand-new database has no legacy tables yet. Prisma Migrate will create
  // them and its transaction-safe migration will build the indexes afterward.
  if (!tables.attemptsExist || !tables.notificationsExist) {
    console.log('Concurrency index prebuild skipped: legacy tables do not exist yet.');
    return;
  }

  await ensureIndex({
    name: 'notifications_userId_createdAt_idx',
    createSql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "notifications_userId_createdAt_idx"
      ON "notifications" ("userId", "createdAt")`,
    isCorrect: (index) =>
      index.definition.includes('("userId", "createdAt")') &&
      index.predicate === null,
  });

  await ensureIndex({
    name: 'exam_attempts_expiresAt_unfinished_idx',
    createSql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "exam_attempts_expiresAt_unfinished_idx"
      ON "exam_attempts" ("expiresAt")
      WHERE "finishedAt" IS NULL`,
    isCorrect: (index) =>
      index.definition.includes('("expiresAt")') &&
      /"finishedAt"\\s+IS NULL/i.test(index.predicate ?? ''),
  });

  // Remove indexes superseded by the new composite and unique indexes only
  // after their replacements are valid and ready for queries.
  await prisma.$executeRawUnsafe(
    'DROP INDEX CONCURRENTLY IF EXISTS "notifications_userId_idx"',
  );
  await prisma.$executeRawUnsafe(
    'DROP INDEX CONCURRENTLY IF EXISTS "exam_attempts_examId_idx"',
  );

  console.log('Concurrency indexes are present, valid, and ready.');
}

main()
  .catch((error) => {
    console.error('Failed to prepare concurrent database indexes:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
