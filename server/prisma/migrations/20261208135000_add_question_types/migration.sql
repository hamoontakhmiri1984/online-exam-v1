CREATE TYPE "QuestionType" AS ENUM ('SINGLE', 'MULTI', 'TRUE_FALSE');

ALTER TABLE "questions"
ADD COLUMN "type" "QuestionType" NOT NULL DEFAULT 'SINGLE',
ADD COLUMN "correctOptionIndexes" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];

UPDATE "questions"
SET "correctOptionIndexes" = ARRAY["correctOptionIndex"];

ALTER TABLE "exam_questions"
ADD COLUMN "typeSnapshot" "QuestionType" NOT NULL DEFAULT 'SINGLE',
ADD COLUMN "correctOptionIndexesSnapshot" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];

UPDATE "exam_questions"
SET "correctOptionIndexesSnapshot" = ARRAY["correctIndexSnapshot"];

CREATE TYPE "MultiAnswerScoring" AS ENUM (
  'ALL_OR_NOTHING',
  'PARTIAL_CREDIT',
  'PARTIAL_WITH_PENALTY'
);

ALTER TABLE "exams"
ADD COLUMN "multiAnswerScoring" "MultiAnswerScoring" NOT NULL DEFAULT 'ALL_OR_NOTHING';
