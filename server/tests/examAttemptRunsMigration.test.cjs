const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) =>
  fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');

const schema = read('../prisma/schema.prisma');
const attemptsMigration = read(
  '../prisma/migrations/20261214090000_add_exam_attempt_runs/migration.sql',
);
const policyMigration = read(
  '../prisma/migrations/20261214100000_add_exam_retake_policy/migration.sql',
);

function model(name) {
  const start = schema.indexOf(\`model \${name} {\`);
  assert.notEqual(start, -1);
  return schema.slice(start, schema.indexOf('\n}', start));
}

function expectIncludes(source, fragment) {
  assert.ok(source.includes(fragment), \`Missing fragment: \${fragment}\`);
}

const destructiveDdl =
  /\bDROP\s+(TABLE|COLUMN|TYPE)\b|\bALTER\s+COLUMN\b/i;
const eventSyncTrigger = 'CREATE TRIGGER "exam_attempt_events_sync_run"';

test('attempt ledger backfills legacy attempts and events', () => {
  const run = model('ExamAttemptRun');
  const event = model('ExamAttemptRunEvent');

  assert.match(run, /attemptNumber\s+Int\s+@default\(1\)/);
  assert.match(run, /@@unique\(\[examId, studentId, attemptNumber\]\)/);
  assert.match(run, /earnedScore\s+Decimal/);
  assert.match(event, /attemptRunId\s+String/);
  expectIncludes(schema, 'attemptRuns ExamAttemptRun[]');

  expectIncludes(attemptsMigration, '"studentId", 1, "answers"');
  expectIncludes(attemptsMigration, 'FROM "exam_attempts"');
  expectIncludes(attemptsMigration, '"attemptId", "type", "createdAt"');
  expectIncludes(attemptsMigration, 'FROM "exam_attempt_events"');
  expectIncludes(attemptsMigration, 'attempt ledger backfill count mismatch');
  expectIncludes(attemptsMigration, 'CREATE TRIGGER "exam_attempts_sync_run"');
  expectIncludes(attemptsMigration, eventSyncTrigger);
  expectIncludes(attemptsMigration, 'ON CONFLICT ("id") DO UPDATE SET');
  expectIncludes(attemptsMigration, "IF TG_OP = 'DELETE' THEN");

  assert.doesNotMatch(attemptsMigration, destructiveDdl);
});

test('retake policy defaults keep legacy exams single-attempt', () => {
  const exam = model('Exam');

  expectIncludes(schema, 'enum AttemptResultPolicy {');
  expectIncludes(exam, 'maxAttempts Int @default(1)');
  expectIncludes(exam, 'attemptResultPolicy AttemptResultPolicy');
  expectIncludes(exam, '@default(HIGHEST)');

  expectIncludes(policyMigration, 'ADD COLUMN "maxAttempts"');
  expectIncludes(policyMigration, 'INTEGER NOT NULL DEFAULT 1');
  expectIncludes(policyMigration, "DEFAULT 'HIGHEST'");
  expectIncludes(policyMigration, 'BETWEEN 1 AND 10');

  assert.doesNotMatch(policyMigration, destructiveDdl);
});
