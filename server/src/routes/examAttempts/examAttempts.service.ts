import type { ExamAttemptRun } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { summarizeAttemptResults } from '../../lib/attemptResultPolicy';

export function serializeAttempt(a: ExamAttemptRun) {
  return {
    id: a.id,
    examId: a.examId,
    studentId: a.studentId,
    attemptNumber: a.attemptNumber,
    answers: a.answers,
    answersRevision: a.answersRevision,
    correctCount: a.correctCount,
    earnedScore: a.earnedScore.toNumber(),
    totalQuestions: a.totalQuestions,
    startedAt: a.startedAt.toISOString(),
    finishedAt: a.finishedAt ? a.finishedAt.toISOString() : null,
    expiresAt: a.expiresAt.toISOString(),
    endedByTimeout: a.endedByTimeout,
  };
}

export async function serializeAttemptWithResultSummary(a: ExamAttemptRun) {
  const [exam, completedAttempts] = await Promise.all([
    prisma.exam.findUniqueOrThrow({
      where: { id: a.examId },
      select: { attemptResultPolicy: true },
    }),
    prisma.examAttemptRun.findMany({
      where: {
        examId: a.examId,
        studentId: a.studentId,
        finishedAt: { not: null },
      },
      select: {
        attemptNumber: true,
        earnedScore: true,
        totalQuestions: true,
        finishedAt: true,
      },
      orderBy: { attemptNumber: 'asc' },
    }),
  ]);

  return {
    ...serializeAttempt(a),
    resultSummary: summarizeAttemptResults(
      completedAttempts,
      exam.attemptResultPolicy,
    ),
  };
}

/**
 * Enforce the exam's answer-review policy for every student-facing result
 * path, including first submission, idempotent finish retries and /me.
 */
export async function serializeStudentAttempt(
  attempt: ExamAttemptRun,
  allowReview: boolean,
) {
  const serialized = await serializeAttemptWithResultSummary(attempt);
  if (attempt.finishedAt && !allowReview) {
    return { ...serialized, answers: undefined };
  }
  return serialized;
}
