import { periodicTask } from './periodicTask';
import { logEvent } from './logger';
import { Prisma } from '@prisma/client';
import type { ExamAttemptRun } from '@prisma/client';
import { prisma } from './prisma';
import { notifyUser } from './notifications';
import { FINISH_GRACE_MS } from './examTiming';
import { getOptionOrder } from './examShuffle';
import { getExamQuestionSnapshot } from './examQuestionSnapshot';

export { FINISH_GRACE_MS };

export type AnswerValue = number | number[];
export type AnswersMap = Record<string, AnswerValue>;

export function sanitizeAnswers(raw: unknown): AnswersMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: AnswersMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
      out[key] = value;
    } else if (Array.isArray(value)) {
      const indexes = [...new Set(value)];
      if (indexes.every((index) => Number.isInteger(index) && index >= 0)) {
        out[key] = indexes;
      }
    }
  }
  return out;
}

export function calculateCorrectCount(
  questions: Array<{
    id: string;
    optionsSnapshot: { length: number };
    correctIndexSnapshot: number;
    typeSnapshot?: 'SINGLE' | 'MULTI' | 'TRUE_FALSE';
    correctOptionIndexesSnapshot?: number[];
  }>,
  answers: AnswersMap,
  shuffleSeed?: string | null,
): number {
  return questions.filter((question) => {
    const optionOrder = getOptionOrder(
      question.optionsSnapshot.length,
      shuffleSeed,
      question.id,
    );
    const answer = answers[question.id];
    if (question.typeSnapshot === 'MULTI') {
      if (!Array.isArray(answer)) return false;
      const mapped = answer.map((displayIndex) => optionOrder[displayIndex]);
      if (
        mapped.some((index) => !Number.isInteger(index)) ||
        new Set(mapped).size !== mapped.length
      ) {
        return false;
      }
      const selected = mapped
        .filter((index): index is number => Number.isInteger(index))
        .sort((a, b) => a - b);
      const correct = [
        ...(question.correctOptionIndexesSnapshot?.length
          ? question.correctOptionIndexesSnapshot
          : [question.correctIndexSnapshot]),
      ].sort((a, b) => a - b);
      return (
        selected.length === correct.length &&
        selected.every((index, position) => index === correct[position])
      );
    }
    if (typeof answer !== 'number') return false;
    const selectedOriginalIndex = optionOrder[answer];
    return selectedOriginalIndex === question.correctIndexSnapshot;
  }).length;
}

export type MultiAnswerScoringMode =
  'ALL_OR_NOTHING' | 'PARTIAL_CREDIT' | 'PARTIAL_WITH_PENALTY';

export function calculateEarnedScore(
  questions: Array<{
    id: string;
    optionsSnapshot: { length: number };
    correctIndexSnapshot: number;
    typeSnapshot?: 'SINGLE' | 'MULTI' | 'TRUE_FALSE';
    correctOptionIndexesSnapshot?: number[];
  }>,
  answers: AnswersMap,
  shuffleSeed?: string | null,
  policy: {
    multiAnswerScoring?: MultiAnswerScoringMode;
    negativeMarkingPenalty?: number;
  } = {},
): number {
  const mode = policy.multiAnswerScoring ?? 'ALL_OR_NOTHING';
  const configuredPenalty = policy.negativeMarkingPenalty ?? 0;
  const penalty =
    Number.isFinite(configuredPenalty) && configuredPenalty >= 0
      ? Math.min(1, configuredPenalty)
      : 0;
  let earned = 0;

  for (const question of questions) {
    const answer = answers[question.id];
    const hasAnswer = Array.isArray(answer)
      ? answer.length > 0
      : answer !== undefined;
    if (!hasAnswer) continue;

    const optionOrder = getOptionOrder(
      question.optionsSnapshot.length,
      shuffleSeed,
      question.id,
    );

    if (question.typeSnapshot !== 'MULTI') {
      const isCorrect =
        typeof answer === 'number' &&
        optionOrder[answer] === question.correctIndexSnapshot;
      earned += isCorrect ? 1 : -penalty;
      continue;
    }

    const correctIndexes = question.correctOptionIndexesSnapshot?.length
      ? question.correctOptionIndexesSnapshot
      : [question.correctIndexSnapshot];
    const correct = new Set(correctIndexes);
    const displayedIndexes = Array.isArray(answer) ? [...new Set(answer)] : [];
    const mappedIndexes = displayedIndexes.map(
      (displayIndex) => optionOrder[displayIndex],
    );
    const invalidSelections = mappedIndexes.filter(
      (index) => !Number.isInteger(index),
    ).length;
    const selected = new Set(
      mappedIndexes.filter((index): index is number => Number.isInteger(index)),
    );
    const correctSelected = [...selected].filter((index) =>
      correct.has(index),
    ).length;
    const wrongSelected =
      selected.size -
      correctSelected +
      invalidSelections +
      (typeof answer === 'number' ? 1 : 0);
    const isExact =
      invalidSelections === 0 &&
      wrongSelected === 0 &&
      selected.size === correct.size &&
      [...correct].every((index) => selected.has(index));

    if (mode === 'ALL_OR_NOTHING') {
      earned += isExact ? 1 : -penalty;
      continue;
    }

    if (mode === 'PARTIAL_CREDIT') {
      if (correctSelected > 0) {
        earned += correctSelected / correct.size;
      } else if (wrongSelected > 0) {
        earned -= penalty;
      }
      continue;
    }

    // This mode's per-option penalty replaces the global wrong-answer
    // penalty for MULTI questions, so a response is never penalized twice.
    const incorrectOptionCount = Math.max(
      1,
      question.optionsSnapshot.length - correct.size,
    );
    earned += Math.max(
      0,
      correctSelected / correct.size - wrongSelected / incorrectOptionCount,
    );
  }

  // Never expose a negative total; keep precision for fractional question credit.
  return Math.round(Math.max(0, earned) * 100_000_000) / 100_000_000;
}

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

  let finalized = 0;
  for (const a of stale) {
    const exam = settingsByExamId.get(a.examId);
    if (!exam) {
      throw new Error('Missing exam scoring settings for expired attempt');
    }
    const { won, attempt } = await finalizeAttempt({
      attemptRunId: a.id,
      examId: a.examId,
      questionsRevision: exam.questionsRevision,
      multiAnswerScoring: exam.multiAnswerScoring,
      negativeMarkingPenalty: exam.negativeMarkingPenalty.toNumber(),
      // Resolve saved answers under the finalizer's row locks.
      finishedAt: a.expiresAt,
      endedByTimeout: true,
    });
    if (!won) continue;
    finalized++;
    await notifyInstructorsAboutFinish(attempt).catch((err) =>
      logEvent('error', 'notifyInstructorsAboutFinish failed:', err),
    );
  }
  return finalized;
}

export function startAttemptSweeper(intervalMs = 60_000) {
  return periodicTask(finalizeExpiredAttempts, intervalMs, (error) =>
    logEvent('error', 'attempt_sweep_failed', error),
  );
}
