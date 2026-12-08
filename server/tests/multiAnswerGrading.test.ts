import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCorrectCount,
  calculateEarnedScore,
  sanitizeAnswers,
} from '../src/lib/attemptFinalize';
import { getOptionOrder } from '../src/lib/examShuffle';

test('sanitizeAnswers preserves valid multi-select arrays and drops invalid values', () => {
  assert.deepEqual(
    sanitizeAnswers({ single: 1, multi: [0, 2, 2], invalid: [1, -1], text: 'x' }),
    { single: 1, multi: [0, 2] },
  );
});

test('calculateCorrectCount requires the exact correct multi-select set', () => {
  const questions = [{
    id: 'multi', optionsSnapshot: ['A', 'B', 'C'], correctIndexSnapshot: 0,
    typeSnapshot: 'MULTI' as const, correctOptionIndexesSnapshot: [0, 2],
  }];
  assert.equal(calculateCorrectCount(questions, { multi: [0, 2] }), 1);
  assert.equal(calculateCorrectCount(questions, { multi: [0] }), 0);
  assert.equal(calculateCorrectCount(questions, { multi: [0, 1, 2] }), 0);
  assert.equal(calculateCorrectCount(questions, { multi: 0 }), 0);
});

test('calculateCorrectCount keeps legacy single answers compatible', () => {
  const questions = [{ id: 'single', optionsSnapshot: ['A', 'B'], correctIndexSnapshot: 1 }];
  assert.equal(calculateCorrectCount(questions, { single: 1 }), 1);
  assert.equal(calculateCorrectCount(questions, { single: [1] }), 0);
});


const multiQuestion = {
  id: 'multi',
  optionsSnapshot: ['A', 'B', 'C', 'D', 'E'],
  correctIndexSnapshot: 0,
  typeSnapshot: 'MULTI' as const,
  correctOptionIndexesSnapshot: [0, 2],
};

const singleQuestion = {
  id: 'single',
  optionsSnapshot: ['A', 'B'],
  correctIndexSnapshot: 0,
  typeSnapshot: 'SINGLE' as const,
};

test('ALL_OR_NOTHING awards only the exact multi-answer set', () => {
  assert.equal(
    calculateEarnedScore(
      [multiQuestion],
      { multi: [0, 2] },
      null,
      { multiAnswerScoring: 'ALL_OR_NOTHING' },
    ),
    1,
  );
  assert.equal(
    calculateEarnedScore(
      [multiQuestion],
      { multi: [0] },
      null,
      { multiAnswerScoring: 'ALL_OR_NOTHING' },
    ),
    0,
  );
});

test('multi-answer scoring maps shuffled display indexes back to the immutable answer key', () => {
  const seed = 'scoring-shuffle-seed';
  const order = getOptionOrder(multiQuestion.optionsSnapshot.length, seed, multiQuestion.id);
  const displayedCorrectIndexes = [order.indexOf(0), order.indexOf(2)];
  assert.equal(
    calculateEarnedScore(
      [multiQuestion],
      { multi: displayedCorrectIndexes },
      seed,
      { multiAnswerScoring: 'ALL_OR_NOTHING' },
    ),
    1,
  );
});

test('PARTIAL_CREDIT awards proportional credit and ignores extra wrong options', () => {
  assert.equal(
    calculateEarnedScore(
      [multiQuestion],
      { multi: [0, 1] },
      null,
      { multiAnswerScoring: 'PARTIAL_CREDIT', negativeMarkingPenalty: 0.25 },
    ),
    0.5,
  );
});

test('PARTIAL_CREDIT applies global negative marking only when no correct option was selected', () => {
  assert.equal(
    calculateEarnedScore(
      [singleQuestion, multiQuestion],
      { single: 0, multi: [1] },
      null,
      { multiAnswerScoring: 'PARTIAL_CREDIT', negativeMarkingPenalty: 0.25 },
    ),
    0.75,
  );
});

test('PARTIAL_WITH_PENALTY deducts wrong selections without applying global penalty twice', () => {
  const score = calculateEarnedScore(
    [multiQuestion],
    { multi: [0, 1] },
    null,
    {
      multiAnswerScoring: 'PARTIAL_WITH_PENALTY',
      negativeMarkingPenalty: 1,
    },
  );
  assert.equal(score, 0.16666667);
});

test('single-choice wrong answers are penalized while unanswered questions are not', () => {
  assert.equal(
    calculateEarnedScore(
      [
        { ...singleQuestion, id: 'correct' },
        { ...singleQuestion, id: 'wrong' },
      ],
      { correct: 0, wrong: 1 },
      null,
      { negativeMarkingPenalty: 0.25 },
    ),
    0.75,
  );
  assert.equal(
    calculateEarnedScore(
      [{ ...singleQuestion, id: 'correct' }, { ...singleQuestion, id: 'blank' }],
      { correct: 0 },
      null,
      { negativeMarkingPenalty: 1 },
    ),
    1,
  );
});

test('earned score is clamped at zero and keeps fractional precision', () => {
  assert.equal(
    calculateEarnedScore(
      [singleQuestion],
      { single: 1 },
      null,
      { negativeMarkingPenalty: 1 },
    ),
    0,
  );
  assert.equal(
    calculateEarnedScore(
      [multiQuestion],
      { multi: [0] },
      null,
      { multiAnswerScoring: 'PARTIAL_CREDIT' },
    ),
    0.5,
  );
});
