-- Keep this migration outside an explicit transaction: PostgreSQL forbids
-- CREATE/DROP INDEX CONCURRENTLY inside a transaction block.
--
-- Recreate the new indexes on retry so a failed CONCURRENTLY build cannot
-- leave an invalid index with the expected name.
DROP INDEX CONCURRENTLY IF EXISTS "notifications_userId_createdAt_idx";
CREATE INDEX CONCURRENTLY "notifications_userId_createdAt_idx"
  ON "notifications" ("userId", "createdAt");

-- Prisma 5.22 cannot represent partial indexes in schema.prisma.
-- The integration test verifies this production-critical index and predicate.
DROP INDEX CONCURRENTLY IF EXISTS "exam_attempts_expiresAt_unfinished_idx";
CREATE INDEX CONCURRENTLY "exam_attempts_expiresAt_unfinished_idx"
  ON "exam_attempts" ("expiresAt")
  WHERE "finishedAt" IS NULL;

-- The composite unique index (examId, studentId) already supports examId-prefix
-- lookups. Keep the studentId-only index for reverse lookups.
DROP INDEX CONCURRENTLY IF EXISTS "notifications_userId_idx";
DROP INDEX CONCURRENTLY IF EXISTS "exam_attempts_examId_idx";
