import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  createExamSchema,
  updateExamSchema,
} from '../src/validation/examSchemas';

const validExam = {
  title: 'Scoring policy test',
  category: 'general',
  groupIds: ['group-1'],
  scheduledAt: '2027-01-01T10:00:00.000Z',
  durationMinutes: 30,
  allowReview: true,
};

test('new exams default to all-or-nothing, no negative marking, and one attempt', () => {
  const parsed = createExamSchema.parse(validExam);
  assert.equal(parsed.multiAnswerScoring, 'ALL_OR_NOTHING');
  assert.equal(parsed.negativeMarkingPenalty, 0);
  assert.equal(parsed.maxAttempts, 1);
  assert.equal(parsed.attemptResultPolicy, 'HIGHEST');
});

test('all supported multi-answer scoring policies are accepted', () => {
  for (const multiAnswerScoring of [
    'ALL_OR_NOTHING',
    'PARTIAL_CREDIT',
    'PARTIAL_WITH_PENALTY',
  ] as const) {
    const parsed = createExamSchema.safeParse({
      ...validExam,
      multiAnswerScoring,
      negativeMarkingPenalty: 0.3333,
    });
    assert.equal(parsed.success, true);
  }
  assert.equal(
    createExamSchema.safeParse({
      ...validExam,
      multiAnswerScoring: 'UNSUPPORTED',
    }).success,
    false,
  );
});

test('negative marking accepts only finite values from zero to one at four-decimal precision', () => {
  for (const invalid of [
    -0.0001,
    1.0001,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    0.33333,
  ]) {
    assert.equal(
      createExamSchema.safeParse({
        ...validExam,
        negativeMarkingPenalty: invalid,
      }).success,
      false,
    );
  }
  assert.equal(
    createExamSchema.safeParse({
      ...validExam,
      negativeMarkingPenalty: 1,
    }).success,
    true,
  );
});

test('legacy update payloads may omit the scoring fields', () => {
  const parsed = updateExamSchema.parse(validExam);
  assert.equal(parsed.multiAnswerScoring, undefined);
  assert.equal(parsed.negativeMarkingPenalty, undefined);
});

test('create endpoint persists the validated scoring policy and penalty', () => {
  const source = readFileSync(
    resolve(__dirname, '../src/routes/exams/exams.routes.ts'),
    'utf8',
  );
  assert.match(
    source,
    /multiAnswerScoring:\s*parsed\.data\.multiAnswerScoring/,
  );
  assert.match(source, /negativeMarkingPenalty:\s*new Prisma\.Decimal\(/);
});

test('update endpoint protects scoring settings after the first attempt under the exam lock', () => {
  const source = readFileSync(
    resolve(__dirname, '../src/routes/exams/exams.service.ts'),
    'utf8',
  );
  assert.match(
    source,
    /data\.multiAnswerScoring\s*\?\?\s*existing\.multiAnswerScoring/,
  );
  assert.match(
    source,
    /data\.negativeMarkingPenalty\s*\?\?\s*existing\.negativeMarkingPenalty/,
  );
  assert.equal(
    (source.match(/assertScoringSettingsEditable\(/g) ?? []).length,
    3,
  );
  assert.match(
    source,
    /return withExamWriteLock\([\s\S]*assertScoringSettingsEditable\(/,
  );
});

test('retake configuration accepts one to ten attempts and supported result policies', () => {
  for (const maxAttempts of [1, 2, 5, 10]) {
    for (const attemptResultPolicy of ['HIGHEST', 'LATEST', 'AVERAGE'] as const) {
      const parsed = createExamSchema.safeParse({
        ...validExam,
        maxAttempts,
        attemptResultPolicy,
      });
      assert.equal(parsed.success, true);
    }
  }
  for (const maxAttempts of [0, 11, 1.5, -1]) {
    assert.equal(
      createExamSchema.safeParse({ ...validExam, maxAttempts }).success,
      false,
    );
  }
  assert.equal(
    createExamSchema.safeParse({
      ...validExam,
      attemptResultPolicy: 'UNSUPPORTED',
    }).success,
    false,
  );
});

test('legacy update payloads preserve retake settings by omitting them', () => {
  const parsed = updateExamSchema.parse(validExam);
  assert.equal(parsed.maxAttempts, undefined);
  assert.equal(parsed.attemptResultPolicy, undefined);
  assert.equal(
    updateExamSchema.safeParse({
      ...validExam,
      maxAttempts: 3,
      attemptResultPolicy: 'LATEST',
    }).success,
    true,
  );
});

test('create and update persist retake settings and lock edits after the first attempt', () => {
  const routes = readFileSync(
    resolve(__dirname, '../src/routes/exams/exams.routes.ts'),
    'utf8',
  );
  const service = readFileSync(
    resolve(__dirname, '../src/routes/exams/exams.service.ts'),
    'utf8',
  );
  assert.match(routes, /maxAttempts:\s*parsed\.data\.maxAttempts/);
  assert.match(routes, /attemptResultPolicy:\s*parsed\.data\.attemptResultPolicy/);
  assert.match(service, /data\.maxAttempts \?\? current\.maxAttempts/);
  assert.match(service, /data\.attemptResultPolicy \?\? current\.attemptResultPolicy/);
  assert.match(service, /attemptCount > 0[\s\S]*nextMaxAttempts !== current\.maxAttempts/);
  assert.match(service, /maxAttempts: nextMaxAttempts/);
  assert.match(service, /attemptResultPolicy: nextAttemptResultPolicy/);
});

test('exam read payload includes configured retake settings', () => {
  const access = readFileSync(
    resolve(__dirname, '../src/lib/examAccess.ts'),
    'utf8',
  );
  const service = readFileSync(
    resolve(__dirname, '../src/routes/exams/exams.service.ts'),
    'utf8',
  );
  assert.match(access, /maxAttempts: number/);
  assert.match(access, /attemptResultPolicy: AttemptResultPolicy/);
  assert.match(service, /maxAttempts: exam.maxAttempts/);
  assert.match(service, /attemptResultPolicy: exam.attemptResultPolicy/);
});
