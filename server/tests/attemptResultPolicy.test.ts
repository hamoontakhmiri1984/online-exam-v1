import test from 'node:test';
import assert from 'node:assert/strict';

import { summarizeAttemptResults } from '../src/lib/attemptResultPolicy';

const finishedAt = new Date('2026-12-14T10:00:00.000Z');

function run(
  attemptNumber: number,
  earnedScore: number,
  totalQuestions: number,
  finished = true,
) {
  return {
    attemptNumber,
    earnedScore,
    totalQuestions,
    finishedAt: finished ? finishedAt : null,
  };
}

test('HIGHEST compares percentages instead of raw earned points', () => {
  const summary = summarizeAttemptResults(
    [run(1, 8, 10), run(2, 9, 20)],
    'HIGHEST',
  );

  assert.deepEqual(summary, {
    policy: 'HIGHEST',
    attemptCount: 2,
    selectedAttemptNumber: 1,
    earnedScore: 8,
    totalQuestions: 10,
    percentage: 80,
  });
});

test('HIGHEST breaks equal-score ties in favor of the newer run', () => {
  const summary = summarizeAttemptResults(
    [run(1, 7, 10), run(2, 14, 20)],
    'HIGHEST',
  );

  assert.equal(summary?.selectedAttemptNumber, 2);
  assert.equal(summary?.percentage, 70);
});

test(
  'LATEST selects the greatest attempt number, independent of input order',
  () => {
  const summary = summarizeAttemptResults(
    [run(3, 6, 10), run(1, 9, 10), run(2, 8, 10)],
    'LATEST',
  );

  assert.equal(summary?.selectedAttemptNumber, 3);
  assert.equal(summary?.earnedScore, 6);
  assert.equal(summary?.percentage, 60);
});

test(
  'AVERAGE averages completed percentages and uses the latest run scale',
  () => {
  const summary = summarizeAttemptResults(
    [run(1, 8, 10), run(2, 9, 20), run(3, 0, 10, false)],
    'AVERAGE',
  );

  assert.deepEqual(summary, {
    policy: 'AVERAGE',
    attemptCount: 2,
    selectedAttemptNumber: null,
    earnedScore: 12.5,
    totalQuestions: 20,
    percentage: 62.5,
  });
});

test(
  'unfinished runs are excluded and Decimal-like scores are supported',
  () => {
  const summary = summarizeAttemptResults(
    [
      {
        attemptNumber: 1,
        earnedScore: { toNumber: () => 7.25 },
        totalQuestions: 10,
        finishedAt,
      },
      run(2, 10, 10, false),
    ],
    'LATEST',
  );

  assert.equal(summary?.attemptCount, 1);
  assert.equal(summary?.earnedScore, 7.25);
  assert.equal(summary?.selectedAttemptNumber, 1);
});

test(
  '90%, then 60%, then an unfinished run distinguish every result policy',
  () => {
  const attempts = [run(1, 9, 10), run(2, 6, 10), run(3, 0, 10, false)];

  const highest = summarizeAttemptResults(attempts, 'HIGHEST');
  const latest = summarizeAttemptResults(attempts, 'LATEST');
  const average = summarizeAttemptResults(attempts, 'AVERAGE');

  assert.equal(highest?.percentage, 90);
  assert.equal(highest?.selectedAttemptNumber, 1);
  assert.equal(latest?.percentage, 60);
  assert.equal(latest?.selectedAttemptNumber, 2);
  assert.equal(average?.percentage, 75);
  assert.equal(average?.attemptCount, 2);
});

test('no completed run produces no result summary', () => {
  assert.equal(
    summarizeAttemptResults([run(1, 0, 10, false)], 'HIGHEST'),
    null,
  );
});
