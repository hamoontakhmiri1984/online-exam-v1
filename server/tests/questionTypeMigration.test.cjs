const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const schema = fs.readFileSync(
  path.resolve(__dirname, '../prisma/schema.prisma'),
  'utf8',
);
const migration = fs.readFileSync(
  path.resolve(
    __dirname,
    '../prisma/migrations/20261208135000_add_question_types/migration.sql',
  ),
  'utf8',
);
const negativeMarkingMigration = fs.readFileSync(
  path.resolve(
    __dirname,
    '../prisma/migrations/20261208143000_add_negative_marking_policy/migration.sql',
  ),
  'utf8',
);
const earnedScoreMigration = fs.readFileSync(
  path.resolve(
    __dirname,
    '../prisma/migrations/20261208150000_add_attempt_earned_score/migration.sql',
  ),
  'utf8',
);

function modelFields(name) {
  const marker = `model ${name} {`;
  const start = schema.indexOf(marker);
  assert.notEqual(start, -1, `Prisma model ${name} must exist`);
  const end = schema.indexOf('\n}', start);
  assert.notEqual(end, -1, `Prisma model ${name} must close`);
  return schema.slice(start, end);
}

test('question type migration adds typed fields and backfills legacy answers', () => {
  assert.ok(schema.includes('enum QuestionType {'));
  assert.ok(schema.includes('  SINGLE\n  MULTI\n  TRUE_FALSE'));

  const question = modelFields('Question');
  assert.ok(question.includes('correctOptionIndex'));
  assert.ok(question.includes('correctOptionIndexes Int[]'));
  assert.ok(question.includes('QuestionType'));
  assert.ok(question.includes('@default(SINGLE)'));

  const snapshot = modelFields('ExamQuestion');
  assert.ok(snapshot.includes('correctIndexSnapshot'));
  assert.ok(snapshot.includes('correctOptionIndexesSnapshot Int[]'));
  assert.ok(snapshot.includes('typeSnapshot'));

  const exam = modelFields('Exam');
  assert.match(exam, /multiAnswerScoring\s+MultiAnswerScoring/);
  assert.ok(exam.includes('@default(ALL_OR_NOTHING)'));

  assert.ok(migration.includes('CREATE TYPE "QuestionType"'));
  assert.ok(migration.includes('ARRAY["correctOptionIndex"]'));
  assert.ok(migration.includes('ARRAY["correctIndexSnapshot"]'));
  assert.ok(migration.includes('CREATE TYPE "MultiAnswerScoring"'));
  assert.ok(
    migration.includes(
      'ADD COLUMN "multiAnswerScoring" "MultiAnswerScoring" NOT NULL DEFAULT \'ALL_OR_NOTHING\'',
    ),
  );
});


test('negative marking migration adds a bounded, disabled-by-default exam policy', () => {
  const exam = modelFields('Exam');
  assert.match(
    exam,
    /negativeMarkingPenalty\s+Decimal\s+@default\(0\)\s+@db\.Decimal\(5,\s*4\)/,
  );
  assert.ok(
    negativeMarkingMigration.includes(
      'ADD COLUMN "negativeMarkingPenalty" DECIMAL(5, 4) NOT NULL DEFAULT 0',
    ),
  );
  assert.ok(
    negativeMarkingMigration.includes(
      'CONSTRAINT "exams_negativeMarkingPenalty_range_check"',
    ),
  );
  assert.ok(negativeMarkingMigration.includes('BETWEEN 0 AND 1'));
});


test('earned score migration preserves historical results and uses exact decimal storage', () => {
  const attempt = modelFields('ExamAttempt');
  assert.match(
    attempt,
    /earnedScore\s+Decimal\s+@default\(0\)\s+@db\.Decimal\(12,\s*8\)/,
  );
  assert.ok(
    earnedScoreMigration.includes(
      'ADD COLUMN "earnedScore" DECIMAL(12, 8) NOT NULL DEFAULT 0',
    ),
  );
  assert.ok(
    earnedScoreMigration.includes(
      'SET "earnedScore" = "correctCount"::DECIMAL(12, 8)',
    ),
  );
  assert.ok(earnedScoreMigration.includes('WHERE "finishedAt" IS NOT NULL'));
});
