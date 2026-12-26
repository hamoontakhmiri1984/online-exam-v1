import { getOptionOrder } from './examShuffle';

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
