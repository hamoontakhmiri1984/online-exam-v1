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
  assert.match(exam, /multiAnswerScoring\\s+MultiAnswerScoring/);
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
