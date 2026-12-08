import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCorrectCount, sanitizeAnswers } from '../src/lib/attemptFinalize';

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
