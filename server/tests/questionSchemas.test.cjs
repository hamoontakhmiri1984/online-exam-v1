const test = require('node:test');
const assert = require('node:assert/strict');

const {
  addBankQuestionsToExamSchema,
  createQuestionSchema,
} = require('../src/validation/questionSchemas');

const legacyQuestion = {
  text: 'Question text',
  options: ['A', 'B', 'C'],
  correctOptionIndex: 1,
};

test('legacy payloads default to a single answer and are normalized to an answer array', () => {
  const parsed = createQuestionSchema.parse(legacyQuestion);
  assert.equal(parsed.type, 'SINGLE');
  assert.deepEqual(parsed.correctOptionIndexes, [1]);
});

test('multi-select questions require at least two unique, in-range correct answers', () => {
  const parsed = createQuestionSchema.parse({
    ...legacyQuestion,
    type: 'MULTI',
    correctOptionIndex: 0,
    correctOptionIndexes: [0, 2],
  });
  assert.equal(parsed.type, 'MULTI');
  assert.deepEqual(parsed.correctOptionIndexes, [0, 2]);

  assert.equal(
    createQuestionSchema.safeParse({
      ...legacyQuestion,
      type: 'MULTI',
      correctOptionIndex: 0,
      correctOptionIndexes: [0],
    }).success,
    false,
  );
  assert.equal(
    createQuestionSchema.safeParse({
      ...legacyQuestion,
      type: 'MULTI',
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 0],
    }).success,
    false,
  );
  assert.equal(
    createQuestionSchema.safeParse({
      ...legacyQuestion,
      type: 'MULTI',
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 5],
    }).success,
    false,
  );
});

test('single-answer questions reject more than one correct option', () => {
  assert.equal(
    createQuestionSchema.safeParse({
      ...legacyQuestion,
      type: 'SINGLE',
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 2],
    }).success,
    false,
  );
});

test('true-false questions have exactly two options and one correct answer', () => {
  const parsed = createQuestionSchema.parse({
    text: 'The statement is true.',
    options: ['درست', 'نادرست'],
    correctOptionIndex: 1,
    type: 'TRUE_FALSE',
  });
  assert.equal(parsed.type, 'TRUE_FALSE');
  assert.deepEqual(parsed.correctOptionIndexes, [1]);

  assert.equal(
    createQuestionSchema.safeParse({
      ...legacyQuestion,
      type: 'TRUE_FALSE',
      correctOptionIndex: 0,
      correctOptionIndexes: [0],
    }).success,
    false,
  );
  assert.equal(
    createQuestionSchema.safeParse({
      text: 'The statement is true.',
      options: ['درست', 'نادرست'],
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 1],
      type: 'TRUE_FALSE',
    }).success,
    false,
  );
});

test('bank question IDs are bounded, normalized and unique', () => {
  assert.deepEqual(addBankQuestionsToExamSchema.parse({
    questionIds: [' question-1 '],
  }), { questionIds: ['question-1'] });

  for (const questionIds of [
    [],
    ['   '],
    ['x'.repeat(129)],
    ['question-1', 'question-1'],
    Array.from({ length: 101 }, (_, index) => `question-${index}`),
  ]) {
    assert.equal(
      addBankQuestionsToExamSchema.safeParse({ questionIds }).success,
      false,
    );
  }
});
