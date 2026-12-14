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
    '../prisma/migrations/20261214090000_add_exam_attempt_runs/migration.sql',
  ),
  'utf8',
);

function modelFields(name) {
  const marker = `model ${name} {`;
  const start = schema.indexOf(marker);
  assert.notEqual(start, -1, `Prisma model ${name} must exist`);
  const end = schema.indexOf('\\n}', start);
  assert.notEqual(end, -1, `Prisma model ${name} must close`);
  return schema.slice(start, end);
}

test('attempt run schema supports numbered runs and separate event history', () => {
  const run = modelFields('ExamAttemptRun');
  assert.match(run, /attemptNumber\\s+Int\\s+@default\\(1\\)/);
  assert.match(run, /@@unique\\(\\[examId, studentId, attemptNumber\\]\\)/);
  assert.match(run, /answersRevision\\s+Int\\s+@default\\(0\\)/);
  assert.match(run, /earnedScore\\s+Decimal/);
  assert.match(run, /events\\s+ExamAttemptRunEvent\\[\\]/);

  const event = modelFields('ExamAttemptRunEvent');
  assert.match(event, /attemptRunId\\s+String/);
  assert.match(event, /@@index\\(\\[attemptRunId, createdAt\\]\\)/);
  assert.match(schema, /attemptRuns\\s+ExamAttemptRun\\[\\]/);
});

test('additive migration backfills legacy attempts and their events without deleting legacy rows', () => {
  assert.ok(migration.includes('CREATE TABLE "exam_attempt_runs"'));
  assert.ok(migration.includes('CREATE TABLE "exam_attempt_run_events"'));
  assert.ok(migration.includes('FROM "exam_attempts"'));
  assert.ok(migration.includes('FROM "exam_attempt_events"'));
  assert.ok(migration.includes('    1,'));
  assert.ok(migration.includes('legacy_attempts <> copied_attempts'));
  assert.ok(migration.includes('legacy_events <> copied_events'));
  assert.ok(migration.includes('ON DELETE RESTRICT'));
  assert.ok(migration.includes('ON DELETE CASCADE'));
  assert.doesNotMatch(migration, /DROP\\s+(TABLE|COLUMN|TYPE)/i);
  assert.doesNotMatch(migration, /ALTER\\s+COLUMN/i);
});
