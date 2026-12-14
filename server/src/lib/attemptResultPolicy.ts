import type { AttemptResultPolicy } from '@prisma/client';

type DecimalLike = number | { toNumber(): number };

export type AttemptResultRun = {
  attemptNumber: number;
  earnedScore: DecimalLike;
  totalQuestions: number;
  finishedAt: Date | null;
};

export type AttemptResultSummary = {
  policy: AttemptResultPolicy;
  attemptCount: number;
  selectedAttemptNumber: number | null;
  earnedScore: number;
  totalQuestions: number;
  percentage: number;
};

function numericScore(value: DecimalLike): number {
  return typeof value === 'number' ? value : value.toNumber();
}

function scorePercentage(run: AttemptResultRun): number {
  if (run.totalQuestions <= 0) return 0;
  return (numericScore(run.earnedScore) / run.totalQuestions) * 100;
}

function roundScore(value: number): number {
  return Math.round(value * 100_000_000) / 100_000_000;
}

function roundPercentage(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Applies the exam's result policy to completed numbered runs.
 * HIGHEST compares percentages, LATEST uses the greatest attempt number,
 * and AVERAGE returns the mean percentage mapped to the latest run's scale.
 */
export function summarizeAttemptResults(
  attempts: AttemptResultRun[],
  policy: AttemptResultPolicy,
): AttemptResultSummary | null {
  const completed = attempts
    .filter((attempt) => attempt.finishedAt !== null)
    .sort((a, b) => a.attemptNumber - b.attemptNumber);

  if (completed.length === 0) return null;

  const latest = completed[completed.length - 1];

  if (policy === 'AVERAGE') {
    const averagePercentage =
      completed.reduce(
        (sum, attempt) => sum + scorePercentage(attempt),
        0,
      ) / completed.length;
    const totalQuestions = latest.totalQuestions;

    return {
      policy,
      attemptCount: completed.length,
      selectedAttemptNumber: null,
      earnedScore: roundScore((averagePercentage / 100) * totalQuestions),
      totalQuestions,
      percentage: roundPercentage(averagePercentage),
    };
  }

  const selected =
    policy === 'LATEST'
      ? latest
      : completed.reduce((best, current) => {
          const bestPercentage = scorePercentage(best);
          const currentPercentage = scorePercentage(current);
          if (currentPercentage > bestPercentage) return current;
          if (
            currentPercentage === bestPercentage &&
            current.attemptNumber > best.attemptNumber
          ) {
            return current;
          }
          return best;
        });

  return {
    policy,
    attemptCount: completed.length,
    selectedAttemptNumber: selected.attemptNumber,
    earnedScore: roundScore(numericScore(selected.earnedScore)),
    totalQuestions: selected.totalQuestions,
    percentage: roundPercentage(scorePercentage(selected)),
  };
}
