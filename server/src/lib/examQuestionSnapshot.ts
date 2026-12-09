import type { ExamQuestion } from '@prisma/client';
import { logEvent } from './logger';
import { prisma } from './prisma';
import { redis } from './redis';

export type ExamQuestionSnapshot = Pick<
  ExamQuestion,
  | 'id'
  | 'examId'
  | 'questionId'
  | 'order'
  | 'textSnapshot'
  | 'optionsSnapshot'
  | 'correctIndexSnapshot'
  | 'typeSnapshot'
  | 'correctOptionIndexesSnapshot'
>;

const CACHE_TTL_SECONDS = 20 * 60;
const cacheKey = (examId: string, revision: number) =>
  `exam:questions:v1:${examId}:${revision}`;

const inFlight = new Map<string, Promise<ExamQuestionSnapshot[]>>();
let cacheWarningReported = false;

function reportCacheFailure(): void {
  if (cacheWarningReported) return;
  cacheWarningReported = true;
  logEvent(
    'warn',
    'exam_question_cache_unavailable',
    new Error('Redis question cache failed; using PostgreSQL'),
  );
}

function parseCachedQuestions(
  raw: string,
  examId: string,
): ExamQuestionSnapshot[] | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return null;

    const valid = value.every((item: unknown) => {
      if (!item || typeof item !== 'object') return false;
      const row = item as Record<string, unknown>;
      return (
        typeof row.id === 'string' &&
        row.examId === examId &&
        (row.questionId === null || typeof row.questionId === 'string') &&
        Number.isInteger(row.order) &&
        typeof row.textSnapshot === 'string' &&
        Array.isArray(row.optionsSnapshot) &&
        row.optionsSnapshot.every((option) => typeof option === 'string') &&
        Number.isInteger(row.correctIndexSnapshot) &&
        (row.typeSnapshot === undefined ||
          ['SINGLE', 'MULTI', 'TRUE_FALSE'].includes(
            String(row.typeSnapshot),
          )) &&
        (row.correctOptionIndexesSnapshot === undefined ||
          (Array.isArray(row.correctOptionIndexesSnapshot) &&
            row.correctOptionIndexesSnapshot.every(Number.isInteger)))
      );
    });

    return valid
      ? value.map((item) => {
          const row = item as Record<string, unknown>;
          return {
            ...row,
            typeSnapshot: row.typeSnapshot ?? 'SINGLE',
            correctOptionIndexesSnapshot: row.correctOptionIndexesSnapshot ?? [
              row.correctIndexSnapshot,
            ],
          } as ExamQuestionSnapshot;
        })
      : null;
  } catch {
    return null;
  }
}

/**
 * Question revisions are incremented in the same PostgreSQL transaction as
 * every question edit. A request holding an older revision can only read/write
 * the older cache key; requests after commit use the new key.
 */
export async function getExamQuestionSnapshot(
  examId: string,
  revision: number,
): Promise<ExamQuestionSnapshot[]> {
  const key = cacheKey(examId, revision);

  if (redis.isReady) {
    try {
      const cached = await redis.get(key);
      if (cached !== null) {
        const questions = parseCachedQuestions(cached, examId);
        if (questions) return questions;
        await redis.del(key);
      }
    } catch {
      reportCacheFailure();
    }
  }

  const pending = inFlight.get(key);
  if (pending) return pending;

  const load = (async () => {
    const questions = await prisma.examQuestion.findMany({
      where: { examId },
      orderBy: { order: 'asc' },
      select: {
        id: true,
        examId: true,
        questionId: true,
        order: true,
        textSnapshot: true,
        optionsSnapshot: true,
        correctIndexSnapshot: true,
        typeSnapshot: true,
        correctOptionIndexesSnapshot: true,
      },
    });

    if (redis.isReady) {
      try {
        await redis.set(key, JSON.stringify(questions), {
          EX: CACHE_TTL_SECONDS,
        });
        cacheWarningReported = false;
      } catch {
        reportCacheFailure();
      }
    }

    return questions;
  })();

  inFlight.set(key, load);
  try {
    return await load;
  } finally {
    if (inFlight.get(key) === load) inFlight.delete(key);
  }
}

/**
 * Best-effort removal of the previous revision. Correctness does not depend
 * on DEL succeeding because committed readers use the incremented revision.
 */
export async function invalidateExamQuestionSnapshot(
  examId: string,
  revision: number,
): Promise<void> {
  if (!redis.isReady) return;
  try {
    await redis.del(cacheKey(examId, revision));
  } catch {
    reportCacheFailure();
  }
}
