import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createPracticeSchema,
  randomPracticeQuestionsSchema,
  updatePracticeSchema,
} from '../src/routes/practice/practice.validation';

const practice = {
  title: 'تمرین ریاضی',
  description: '',
  groupIds: ['group-a'],
  questionIds: ['question-a'],
};

test('practice identifiers are normalized before persistence', () => {
  const parsed = createPracticeSchema.parse({
    ...practice,
    groupIds: [' group-a '],
    questionIds: [' question-a '],
  });

  assert.deepEqual(parsed.groupIds, ['group-a']);
  assert.deepEqual(parsed.questionIds, ['question-a']);
});

test('practice identifiers reject blanks, oversized values and normalized duplicates', () => {
  for (const ids of [
    ['   '],
    ['x'.repeat(101)],
    ['question-a', ' question-a '],
  ]) {
    assert.equal(
      createPracticeSchema.safeParse({
        ...practice,
        questionIds: ids,
      }).success,
      false,
    );
    assert.equal(
      updatePracticeSchema.safeParse({
        ...practice,
        questionIds: ids,
      }).success,
      false,
    );
  }
});

test('random practice bank and exclusion IDs use the same bounded rules', () => {
  const input = {
    bankIds: ['bank-a'],
    counts: { Easy: 1, Medium: 0, Hard: 0 },
    excludeQuestionIds: [],
  };

  assert.deepEqual(
    randomPracticeQuestionsSchema.parse({
      ...input,
      bankIds: [' bank-a '],
      excludeQuestionIds: [' question-a '],
    }).bankIds,
    ['bank-a'],
  );

  for (const key of ['bankIds', 'excludeQuestionIds']) {
    for (const value of ['   ', 'x'.repeat(101)]) {
      assert.equal(
        randomPracticeQuestionsSchema.safeParse({
          ...input,
          [key]: [value],
        }).success,
        false,
      );
    }
  }
});
