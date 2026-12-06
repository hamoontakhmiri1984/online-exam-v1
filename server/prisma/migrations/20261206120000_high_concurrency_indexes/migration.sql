-- Keep this migration to one statement: PostgreSQL does not allow concurrent
-- index builds inside a transaction block.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "exam_attempts_expiration_active_idx"
  ON "exam_attempts" ("expiresAt")
  WHERE "finishedAt" IS NULL;
