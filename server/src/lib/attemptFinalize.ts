import { periodicTask } from './periodicTask';
import { logEvent } from './logger';
import { Prisma } from '@prisma/client';
import type { ExamAttemptRun } from '@prisma/client';
import { prisma } from './prisma';
import { notifyUser } from './notifications';
import { FINISH_GRACE_MS } from './examTiming';
import { getExamQuestionSnapshot } from './examQuestionSnapshot';

export { FINISH_GRACE_MS };

import {
  calculateCorrectCount,
  calculateEarnedScore,
  sanitizeAnswers,
} from './attemptScoring';
import type { AnswersMap, MultiAnswerScoringMode } from './attemptScoring';

export {
  calculateCorrectCount,
  calculateEarnedScore,
  sanitizeAnswers,
} from './attemptScoring';
export type {
  AnswerValue,
  AnswersMap,
  MultiAnswerScoringMode,
} from './attemptScoring';

// Only the winning atomic finalizer may emit notifications.
export async function finalizeAttempt(input: {
  attemptRunId: string;
  examId: string;
  questionsRevision: number;
  answers?: AnswersMap;
  finishedAt: Date;
  endedByTimeout: boolean;
  multiAnswerScoring: MultiAnswerScoringMode;
  negativeMarkingPenalty: number;
}): Promise<{ won: boolean; attempt: ExamAttemptRun }> {
  const questions = await getExamQuestionSnapshot(
    input.examId,
    input.questionsRevision,
  );

  return prisma.$transaction(async (tx) => {
    // Match the legacy autosave trigger's lock order to avoid deadlocks:
    // autosave locks exam_attempts first, then synchronizes exam_attempt_runs.
    await tx.$queryRaw`
      SELECT "id" FROM "exam_attempts"
      WHERE "id" = ${input.attemptRunId}
      FOR UPDATE
    `;
    await tx.$queryRaw`
      SELECT "id" FROM "exam_attempt_runs"
      WHERE "id" = ${input.attemptRunId}
      FOR UPDATE
    `;

    const current = await tx.examAttemptRun.findUniqueOrThrow({
      where: { id: input.attemptRunId },
    });
    if (current.finishedAt) return { won: false, attempt: current };

    // A timeout finalizer reads the latest saved answers only after both rows
    // are locked, so a concurrent autosave cannot make it grade stale data.
    const answers = input.answers ?? sanitizeAnswers(current.answers);
    const correctCount = calculateCorrectCount(
      questions,
      answers,
      current.shuffleSeed,
    );
    const earnedScore = calculateEarnedScore(
      questions,
      answers,
      current.shuffleSeed,
      {
        multiAnswerScoring: input.multiAnswerScoring,
        negativeMarkingPenalty: input.negativeMarkingPenalty,
      },
    );
    const finalData = {
      answers,
      correctCount,
      earnedScore: new Prisma.Decimal(earnedScore),
      totalQuestions: questions.length,
      finishedAt: input.finishedAt,
      endedByTimeout: input.endedByTimeout,
    };

    const { count } = await tx.examAttemptRun.updateMany({
      where: { id: input.attemptRunId, finishedAt: null },
      data: finalData,
    });

    if (count === 1) {
      // Keep the old one-attempt API response compatible during the
      // lifecycle cutover. Its database trigger mirrors this write back to
      // the run row in the same transaction.
      await tx.examAttempt.updateMany({
        where: { id: input.attemptRunId, finishedAt: null },
        data: finalData,
      });
    }

    const attempt = await tx.examAttemptRun.findUniqueOrThrow({
      where: { id: input.attemptRunId },
    });
    return { won: count === 1, attempt };
  });
}

export async function notifyInstructorsAboutFinish(attempt: {
  examId: string;
  studentId: string;
  correctCount: number;
  earnedScore: { toNumber(): number };
  totalQuestions: number;
}): Promise<void> {
  const [student, exam] = await Promise.all([
    prisma.user.findUnique({
      where: { id: attempt.studentId },
      select: { name: true },
    }),
    prisma.exam.findUnique({
      where: { id: attempt.examId },
      select: { title: true, groups: { select: { instructorId: true } } },
    }),
  ]);
  if (!exam) return;

  const instructorIds = [...new Set(exam.groups.map((g) => g.instructorId))];
  const studentName = student?.name ?? 'یه دانشجو';
  await Promise.all(
    instructorIds.map((instructorId) =>
      notifyUser(
        instructorId,
        `${studentName} آزمون «${exam.title}» رو با نمره‌ی ${attempt.earnedScore.toNumber().toLocaleString('fa-IR', { maximumFractionDigits: 2 })} از ${attempt.totalQuestions} تموم کرد (${attempt.correctCount} پاسخ کاملاً صحیح)`,
        'award',
      ),
    ),
  );
}

// Process expired attempt candidates independently.
type ExpiredAttemptCandidate = Pick<
  ExamAttemptRun,
  'id' | 'examId' | 'expiresAt'
>;

type ExpiredAttemptScoringSettings = {
  questionsRevision: number;
  multiAnswerScoring: MultiAnswerScoringMode;
  negativeMarkingPenalty: { toNumber(): number };
};

type ExpiredAttemptSweepDependencies = {
  finalizeAttempt?: typeof finalizeAttempt;
  notifyInstructors?: typeof notifyInstructorsAboutFinish;
  onAttemptError?: (attempt: ExpiredAttemptCandidate, error: unknown) => void;
};

function reportExpiredAttemptError(
  candidate: ExpiredAttemptCandidate,
  error: unknown,
): void {
  const message = error instanceof Error ? error.message : String(error);
  logEvent(
    'error',
    'attempt_sweep_attempt_failed',
    new Error(
      `Expired attempt ${candidate.id} for exam ${candidate.examId}: ${message}`
    ),
  );
}

// Keep failures isolated: one damaged/stale run must not block other students.
export async function finalizeExpiredAttemptBatch(
  stale: readonly ExpiredAttemptCandidate[],
  settingsByExamId: ReadonlyMap<string, ExpiredAttemptScoringSettings>,
  dependencies: ExpiredAttemptSweepDependencies = {},
): Promise<number> {
  const finalize = dependencies.finalizeAttempt ?? finalizeAttempt;
  const notify =
    dependencies.notifyInstructors ?? notifyInstructorsAboutFinish;
  const reportAttemptError =
    dependencies.onAttemptError ?? reportExpiredAttemptError;

  let finalized = 0;
  for (const attempt of stale) {
    try {
      const exam = settingsByExamId.get(attempt.examId);
      if (!exam) {
        throw new Error('Missing exam scoring settings for expired attempt');
      }

      const { won, attempt: finalizedAttempt } = await finalize({
        attemptRunId: attempt.id,
        examId: attempt.examId,
        questionsRevision: exam.questionsRevision,
        multiAnswerScoring: exam.multiAnswerScoring,
        negativeMarkingPenalty: exam.negativeMarkingPenalty.toNumber(),
        // Resolve saved answers under the finalizer's row locks.
        finishedAt: attempt.expiresAt,
        endedByTimeout: true,
      });
      if (!won) continue;

      finalized++;
      await notify(finalizedAttempt).catch((error) =>
        logEvent('error', 'notifyInstructorsAboutFinish failed:', error),
      );
    } catch (error) {
      reportAttemptError(attempt, error);
    }
  }

  return finalized;
}

// Finalize abandoned attempts using saved answers after the grace period.
export async function finalizeExpiredAttempts(
  opts: {
    examId?: string;
    examIds?: string[];
    studentId?: string;
    limit?: number;
  } = {},
): Promise<number> {
  const stale = await prisma.examAttemptRun.findMany({
    where: {
      finishedAt: null,
      expiresAt: { lt: new Date(Date.now() - FINISH_GRACE_MS) },
      ...(opts.examId
        ? { examId: opts.examId }
        : opts.examIds
          ? { examId: { in: opts.examIds } }
          : {}),
      ...(opts.studentId ? { studentId: opts.studentId } : {}),
    },
    take: opts.limit ?? 200,
  });

  if (stale.length === 0) return 0;

  // Fetch one revision per affected exam; all attempts for an exam share its
  // immutable question snapshot after the first attempt begins.
  const examIds = [...new Set(stale.map((attempt) => attempt.examId))];
  const examSettings = await prisma.exam.findMany({
    where: { id: { in: examIds } },
    select: {
      id: true,
      questionsRevision: true,
      multiAnswerScoring: true,
      negativeMarkingPenalty: true,
    },
  });
  const settingsByExamId = new Map(examSettings.map((exam) => [exam.id, exam]));

  return finalizeExpiredAttemptBatch(stale, settingsByExamId);
}

export function startAttemptSweeper(intervalMs = 60_000) {
  return periodicTask(finalizeExpiredAttempts, intervalMs, (error) =>
    logEvent('error', 'attempt_sweep_failed', error),
  );
}

