-- Add a new numbered attempt ledger; keep legacy rows and constraints untouched.
CREATE TABLE "exam_attempt_runs" (
  "id" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "attemptNumber" INTEGER NOT NULL DEFAULT 1,
  "answers" JSONB NOT NULL,
  "answersRevision" INTEGER NOT NULL DEFAULT 0,
  "correctCount" INTEGER NOT NULL,
  "totalQuestions" INTEGER NOT NULL,
  "earnedScore" DECIMAL(12,8) NOT NULL DEFAULT 0,
  "startedAt" TIMESTAMP(3) NOT NULL,
  "finishedAt" TIMESTAMP(3),
  "endedByTimeout" BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "shuffleSeed" TEXT,
  CONSTRAINT "exam_attempt_runs_pkey" PRIMARY KEY ("id")
);

-- Keep the new ledger synchronized while an older API process is still running.
CREATE OR REPLACE FUNCTION "sync_legacy_exam_attempt_run"()
RETURNS trigger AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM "exam_attempt_runs" WHERE "id" = OLD."id";
    RETURN OLD;
  END IF;

  INSERT INTO "exam_attempt_runs" (
    "id", "examId", "studentId", "attemptNumber", "answers", "answersRevision",
    "correctCount", "totalQuestions", "earnedScore", "startedAt", "finishedAt",
    "endedByTimeout", "expiresAt", "shuffleSeed"
  ) VALUES (
    NEW."id", NEW."examId", NEW."studentId", 1, NEW."answers", NEW."answersRevision",
    NEW."correctCount", NEW."totalQuestions", NEW."earnedScore", NEW."startedAt",
    NEW."finishedAt", NEW."endedByTimeout", NEW."expiresAt", NEW."shuffleSeed"
  )
  ON CONFLICT ("id") DO UPDATE SET
    "answers" = EXCLUDED."answers",
    "answersRevision" = EXCLUDED."answersRevision",
    "correctCount" = EXCLUDED."correctCount",
    "totalQuestions" = EXCLUDED."totalQuestions",
    "earnedScore" = EXCLUDED."earnedScore",
    "finishedAt" = EXCLUDED."finishedAt",
    "endedByTimeout" = EXCLUDED."endedByTimeout",
    "expiresAt" = EXCLUDED."expiresAt",
    "shuffleSeed" = EXCLUDED."shuffleSeed";
  RETURN NEW;
END;
$function$ LANGUAGE plpgsql;

CREATE TRIGGER "exam_attempts_sync_run"
AFTER INSERT OR UPDATE OR DELETE ON "exam_attempts"
FOR EACH ROW EXECUTE FUNCTION "sync_legacy_exam_attempt_run"();

INSERT INTO "exam_attempt_runs" (
  "id", "examId", "studentId", "attemptNumber", "answers", "answersRevision",
  "correctCount", "totalQuestions", "earnedScore", "startedAt", "finishedAt",
  "endedByTimeout", "expiresAt", "shuffleSeed"
)
SELECT
  "id", "examId", "studentId", 1, "answers", "answersRevision",
  "correctCount", "totalQuestions", "earnedScore", "startedAt", "finishedAt",
  "endedByTimeout", "expiresAt", "shuffleSeed"
FROM "exam_attempts"
ON CONFLICT ("id") DO UPDATE SET
  "answers" = EXCLUDED."answers",
  "answersRevision" = EXCLUDED."answersRevision",
  "correctCount" = EXCLUDED."correctCount",
  "totalQuestions" = EXCLUDED."totalQuestions",
  "earnedScore" = EXCLUDED."earnedScore",
  "finishedAt" = EXCLUDED."finishedAt",
  "endedByTimeout" = EXCLUDED."endedByTimeout",
  "expiresAt" = EXCLUDED."expiresAt",
  "shuffleSeed" = EXCLUDED."shuffleSeed";

CREATE TABLE "exam_attempt_run_events" (
  "id" TEXT NOT NULL,
  "attemptRunId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exam_attempt_run_events_pkey" PRIMARY KEY ("id")
);

CREATE OR REPLACE FUNCTION "sync_legacy_exam_attempt_run_event"()
RETURNS trigger AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM "exam_attempt_run_events" WHERE "id" = OLD."id";
    RETURN OLD;
  END IF;

  INSERT INTO "exam_attempt_run_events" ("id", "attemptRunId", "type", "createdAt")
  VALUES (NEW."id", NEW."attemptId", NEW."type", NEW."createdAt")
  ON CONFLICT ("id") DO UPDATE SET
    "attemptRunId" = EXCLUDED."attemptRunId",
    "type" = EXCLUDED."type",
    "createdAt" = EXCLUDED."createdAt";
  RETURN NEW;
END;
$function$ LANGUAGE plpgsql;

CREATE TRIGGER "exam_attempt_events_sync_run"
AFTER INSERT OR UPDATE OR DELETE ON "exam_attempt_events"
FOR EACH ROW EXECUTE FUNCTION "sync_legacy_exam_attempt_run_event"();
INSERT INTO "exam_attempt_run_events" ("id", "attemptRunId", "type", "createdAt")
SELECT "id", "attemptId", "type", "createdAt" FROM "exam_attempt_events"
ON CONFLICT ("id") DO UPDATE SET
  "attemptRunId" = EXCLUDED."attemptRunId",
  "type" = EXCLUDED."type",
  "createdAt" = EXCLUDED."createdAt";

CREATE UNIQUE INDEX "exam_attempt_runs_examId_studentId_attemptNumber_key"
  ON "exam_attempt_runs"("examId", "studentId", "attemptNumber");
CREATE INDEX "exam_attempt_runs_studentId_startedAt_idx"
  ON "exam_attempt_runs"("studentId", "startedAt");
CREATE INDEX "exam_attempt_runs_examId_startedAt_idx"
  ON "exam_attempt_runs"("examId", "startedAt");
CREATE INDEX "exam_attempt_run_events_attemptRunId_createdAt_idx"
  ON "exam_attempt_run_events"("attemptRunId", "createdAt");

ALTER TABLE "exam_attempt_runs" ADD CONSTRAINT "exam_attempt_runs_examId_fkey"
  FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_attempt_runs" ADD CONSTRAINT "exam_attempt_runs_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "exam_attempt_run_events" ADD CONSTRAINT "exam_attempt_run_events_attemptRunId_fkey"
  FOREIGN KEY ("attemptRunId") REFERENCES "exam_attempt_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DO $$
DECLARE source_attempts BIGINT; copied_attempts BIGINT;
        source_events BIGINT; copied_events BIGINT;
BEGIN
  SELECT COUNT(*) INTO source_attempts FROM "exam_attempts";
  SELECT COUNT(*) INTO copied_attempts FROM "exam_attempt_runs";
  SELECT COUNT(*) INTO source_events FROM "exam_attempt_events";
  SELECT COUNT(*) INTO copied_events FROM "exam_attempt_run_events";
  IF source_attempts <> copied_attempts OR source_events <> copied_events THEN
    RAISE EXCEPTION 'attempt ledger backfill count mismatch';
  END IF;
END $$;
