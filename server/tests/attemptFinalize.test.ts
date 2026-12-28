import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExamAttemptRun } from '@prisma/client';

import { finalizeExpiredAttemptBatch } from '../src/lib/attemptFinalize';
import type { finalizeAttempt } from '../src/lib/attemptFinalize';

function makeFinalizedAttempt(
  input: Parameters<typeof finalizeAttempt>[0],
): ExamAttemptRun {
  return {
    id: input.attemptRunId,
    examId: input.examId,
    studentId: `student-${input.attemptRunId}`,
    attemptNumber: 1,
    answers: [],
    answersRevision: 0,
    correctCount: 1,
    totalQuestions: 1,
    earnedScore: {
      toNumber: () => 1,
    } as unknown as ExamAttemptRun['earnedScore'],
    startedAt: input.finishedAt,
    finishedAt: input.finishedAt,
    endedByTimeout: input.endedByTimeout,
    expiresAt: input.finishedAt,
    shuffleSeed: null,
  };
}

const validSettings = {
  questionsRevision: 1,
  multiAnswerScoring: 'ALL_OR_NOTHING' as const,
  negativeMarkingPenalty: { toNumber: () => 0 },
};

test('sweep continues after a finalizer error', async () => {
  const processed: string[] = [];
  const notified: string[] = [];
  const failures: string[] = [];

  const finalized = await finalizeExpiredAttemptBatch(
    [
      {
        id: 'run-1',
        examId: 'exam-1',
        expiresAt: new Date('2026-12-01T10:00:00Z'),
      },
      {
        id: 'run-2',
        examId: 'exam-1',
        expiresAt: new Date('2026-12-01T10:01:00Z'),
      },
      {
        id: 'run-3',
        examId: 'exam-1',
        expiresAt: new Date('2026-12-01T10:02:00Z'),
      },
    ],
    new Map([['exam-1', validSettings]]),
    {
      finalizeAttempt: async (input) => {
        processed.push(input.attemptRunId);
        if (input.attemptRunId === 'run-1') {
          throw new Error('question snapshot unavailable');
        }
        return { won: true, attempt: makeFinalizedAttempt(input) };
      },
      notifyInstructors: async (attempt) => {
        notified.push(attempt.studentId);
      },
      onAttemptError: (attempt, error) => {
        assert.ok(error instanceof Error);
        failures.push(attempt.id);
      },
    },
  );

  assert.equal(finalized, 2);
  assert.deepEqual(processed, ['run-1', 'run-2', 'run-3']);
  assert.deepEqual(failures, ['run-1']);
  assert.deepEqual(notified, ['student-run-2', 'student-run-3']);
});

test('missing settings only fail their own attempt', async () => {
  const processed: string[] = [];
  const failures: string[] = [];
  const finalized = await finalizeExpiredAttemptBatch(
    [
      {
        id: 'run-missing',
        examId: 'exam-missing',
        expiresAt: new Date('2026-12-01T10:00:00Z'),
      },
      {
        id: 'run-valid',
        examId: 'exam-1',
        expiresAt: new Date('2026-12-01T10:01:00Z'),
      },
    ],
    new Map([['exam-1', validSettings]]),
    {
      finalizeAttempt: async (input) => {
        processed.push(input.attemptRunId);
        return { won: true, attempt: makeFinalizedAttempt(input) };
      },
      notifyInstructors: async () => {},
      onAttemptError: (attempt, error) => {
        assert.ok(error instanceof Error);
        failures.push(attempt.id);
      },
    },
  );

  assert.equal(finalized, 1);
  assert.deepEqual(processed, ['run-valid']);
  assert.deepEqual(failures, ['run-missing']);
});
