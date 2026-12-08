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

function modelFields(name) {
  const match = schema.match(
    new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`),
  );
  assert.ok(match, `Prisma model ${name} must exist`);
  return match[1];
}

test('question type migration adds typed fields and backfills legacy answers', () => {
  assert.match(
    schema,
    /enum QuestionType \\{\\s+SINGLE\\s+MULTI\\s+TRUE_FALSE\\s+\\}/,
  );

  const question = modelFields('Question');
  assert.match(question, /correctOptionIndex\\s+Int/);
  assert.match(question, /correctOptionIndexes\\s+Int\\[\\]\\s+@default\\(\\[\\]\\)/);
  assert.match(question, /type\\s+QuestionType\\s+@default\\(SINGLE\\)/);

  const snapshot = modelFields('ExamQuestion');
  assert.match(snapshot, /correctIndexSnapshot\\s+Int/);
  assert.match(snapshot, /correctOptionIndexesSnapshot\\s+Int\\[\\]\\s+@default\\(\\[\\]\\)/);
  assert.match(snapshot, /typeSnapshot\\s+QuestionType\\s+@default\\(SINGLE\\)/);

  assert.match(migration, /CREATE TYPE "QuestionType"/);
  assert.match(
    migration,
    /UPDATE "questions"\\s+SET "correctOptionIndexes" = ARRAY\\["correctOptionIndex"\\]/,
  );
  assert.match(
    migration,
    /UPDATE "exam_questions"\\s+SET "correctOptionIndexesSnapshot" = ARRAY\\["correctIndexSnapshot"\\]/,
  );
});
