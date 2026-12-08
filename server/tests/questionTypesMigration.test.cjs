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
    '../prisma/migrations/20261208110000_add_question_types/migration.sql',
  ),
  'utf8',
);

test('question type schema is additive and keeps legacy answer columns', () => {
  assert.match(
    schema,
    /enum QuestionType\s*\{\s*SINGLE\s+MULTI\s+TRUE_FALSE\s*\}/,
  );
  assert.match(schema, /correctOptionIndex\s+Int\b/);
  assert.match(schema, /correctOptionIndexes\s+Int\[\]\s+@default\(\[\]\)/);
  assert.match(schema, /type\s+QuestionType\s+@default\(SINGLE\)/);
  assert.match(schema, /correctIndexSnapshot\s+Int\b/);
  assert.match(
    schema,
    /correctOptionIndexesSnapshot\s+Int\[\]\s+@default\(\[\]\)/,
  );
  assert.match(schema, /typeSnapshot\s+QuestionType\s+@default\(SINGLE\)/);
});

test('migration backfills every existing single-answer key into an array', () => {
  assert.match(
    migration,
    /CREATE TYPE "QuestionType" AS ENUM \('SINGLE', 'MULTI', 'TRUE_FALSE'\)/,
  );
  assert.match(
    migration,
    /ADD COLUMN "type" "QuestionType" NOT NULL DEFAULT 'SINGLE'/,
  );
  assert.match(
    migration,
    /ADD COLUMN "typeSnapshot" "QuestionType" NOT NULL DEFAULT 'SINGLE'/,
  );
  assert.match(
    migration,
    /UPDATE "questions"\s+SET "correctOptionIndexes" = ARRAY\["correctOptionIndex"\]/,
  );
  assert.match(
    migration,
    /UPDATE "exam_questions"\s+SET "correctOptionIndexesSnapshot" = ARRAY\["correctIndexSnapshot"\]/,
  );
  assert.doesNotMatch(migration, /DROP COLUMN|ALTER COLUMN .* TYPE/i);
});
