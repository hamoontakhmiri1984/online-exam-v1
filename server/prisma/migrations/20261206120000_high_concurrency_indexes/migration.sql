-- Replace redundant/single-column indexes with indexes that match hot paths.
-- CONCURRENTLY avoids taking a write-blocking table lock during production rollout.
-- Prisma Migrate executes this PostgreSQL migration without wrapping it in a transaction.

DROP INDEX CONCURRENTLY IF EXISTS "exam_attempts_examId_idx";
DROP INDEX CONCURRENTLY IF EXISTS "notifications_userId_idx";

CREATE INDEX CONCURRENTLY IF NOT EXISTS "notifications_userId_createdAt_idx"
  ON "notifications" ("userId", "createdAt" DESC);

-- Sweeper query always filters finishedAt IS NULL and ranges over expiresAt.
-- Keep finished attempts out of this index to reduce its size and write overhead.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "exam_attempts_expiration_active_idx"
  ON "exam_attempts" ("expiresAt")
  WHERE "finishedAt" IS NULL;
