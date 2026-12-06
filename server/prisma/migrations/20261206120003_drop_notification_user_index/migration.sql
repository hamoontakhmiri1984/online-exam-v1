-- The composite user/date index now covers userId-prefix lookups.
DROP INDEX CONCURRENTLY IF EXISTS "notifications_userId_idx";
