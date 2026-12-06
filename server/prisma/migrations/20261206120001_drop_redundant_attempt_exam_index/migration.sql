-- The unique (examId, studentId) index already serves examId-prefix lookups.
DROP INDEX CONCURRENTLY IF EXISTS "exam_attempts_examId_idx";
