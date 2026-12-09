ALTER TABLE "exam_attempts"
ADD COLUMN "earnedScore" DECIMAL(12, 8) NOT NULL DEFAULT 0;

-- Preserve historical results: before weighted scoring, each correct answer
-- contributed exactly one point and no negative marking was available.
UPDATE "exam_attempts"
SET "earnedScore" = "correctCount"::DECIMAL(12, 8)
WHERE "finishedAt" IS NOT NULL;
