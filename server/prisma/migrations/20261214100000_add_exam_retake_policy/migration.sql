-- Add configurable retake limits and final-result aggregation.
-- Existing exams remain single-attempt until instructors explicitly change the setting.
CREATE TYPE "AttemptResultPolicy" AS ENUM ('HIGHEST', 'LATEST', 'AVERAGE');

ALTER TABLE "exams"
  ADD COLUMN "maxAttempts" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "attemptResultPolicy" "AttemptResultPolicy" NOT NULL DEFAULT 'HIGHEST';

ALTER TABLE "exams"
  ADD CONSTRAINT "exams_maxAttempts_range_check"
  CHECK ("maxAttempts" BETWEEN 1 AND 10);
