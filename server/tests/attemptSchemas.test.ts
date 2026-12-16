import test from 'node:test';
import assert from 'node:assert/strict';

import {
  autosaveAnswersSchema,
  finishAttemptSchema,
} from '../src/validation/attemptSchemas';

test('attempt answers accept bounded question IDs and valid option selections', () => {
  const parsed = finishAttemptSchema.parse({
    answers: {
      'question-1': 2,
      'question-2': [0, 3],
    },
  });

  assert.deepEqual(parsed.answers, {
    'question-1': 2,
    'question-2': [0, 3],
  });
});

test('attempt answers reject malformed IDs and selections beyond question options', () => {
  for (const answers of [
    { '': 0 },
    { ['x'.repeat(129)]: 0 },
    { '   ': 0 },
    { 'question-1': Array.from({ length: 11 }, (_, index) => index) },
    { 'question-1': [1, 1] },
  ]) {
    assert.equal(finishAttemptSchema.safeParse({ answers }).success, false);
    assert.equal(
      autosaveAnswersSchema.safeParse({ answers, revision: 1 }).success,
      false,
    );
  }
});
