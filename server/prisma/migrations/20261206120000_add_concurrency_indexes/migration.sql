-- Prisma applies PostgreSQL migrations inside a transaction, so CONCURRENTLY
-- cannot be used here. Production deploys prebuild these indexes with the
-- standalone prepare-concurrency-indexes.cjs script before migrate deploy.
-- These IF NOT EXISTS statements are the safe fallback for fresh databases
-- and for operators who run Prisma Migrate directly.
CREATE INDEX IF NOT EXISTS "notifications_userId_createdAt_idx"
  ON "notifications" ("userId", "createdAt");

-- Prisma 5.22 cannot represent this partial predicate in schema.prisma.
CREATE INDEX IF NOT EXISTS "exam_attempts_expiresAt_unfinished_idx"
  ON "exam_attempts" ("expiresAt")
  WHERE "finishedAt" IS NULL;

-- The composite unique index (examId, studentId) already supports examId-prefix
-- lookups. Keep the studentId-only index for reverse lookups.
DROP INDEX IF EXISTS "notifications_userId_idx";
DROP INDEX IF EXISTS "exam_attempts_examId_idx";
