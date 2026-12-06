-- Supports per-user notification filtering with newest-first ordering.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "notifications_userId_createdAt_idx"
  ON "notifications" ("userId", "createdAt" DESC);
