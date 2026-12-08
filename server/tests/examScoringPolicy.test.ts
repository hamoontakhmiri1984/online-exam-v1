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

test('new exams default to all-or-nothing and no negative marking', () => {
  const parsed = createExamSchema.parse(validExam);
  assert.equal(parsed.multiAnswerScoring, 'ALL_OR_NOTHING');
  assert.equal(parsed.negativeMarkingPenalty, 0);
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

test(
  'negative marking accepts only finite values from zero to one at four-decimal precision',
  () => {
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
  },
);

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
  assert.match(
    source,
    /negativeMarkingPenalty:\s*new Prisma\.Decimal\(/,
  );
});

test(
  'update endpoint protects scoring settings after the first attempt under the exam lock',
  () => {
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
  },
);
