-- Build the replacement before dropping the legacy userId-only index.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "notifications_userId_createdAt_idx"
  ON "notifications" ("userId", "createdAt" DESC);
