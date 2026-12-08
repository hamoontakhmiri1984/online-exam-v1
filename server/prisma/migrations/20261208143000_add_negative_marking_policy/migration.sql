ALTER TABLE "exams"
  ADD COLUMN "negativeMarkingPenalty" DECIMAL(5, 4) NOT NULL DEFAULT 0,
  ADD CONSTRAINT "exams_negativeMarkingPenalty_range_check"
    CHECK ("negativeMarkingPenalty" BETWEEN 0 AND 1);
