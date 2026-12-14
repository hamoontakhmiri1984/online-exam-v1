const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const schema = fs.readFileSync(
  path.resolve(__dirname, '../prisma/schema.prisma'),
  'utf8',
);
const retakePolicyMigration = fs.readFileSync(
  path.resolve(
    __dirname,
    '../prisma/migrations/20261214100000_add_exam_retake_policy/migration.sql',
  ),
  'utf8',
);
const migration = fs.readFileSync(
  path.resolve(
    __dirname,
    '../prisma/migrations/20261214090000_add_exam_attempt_runs/migration.sql',
  ),
  'utf8',
);

const model = (name) => {
  const start = schema.indexOf(`model ${name} {`);
  assert.notEqual(start, -1);
  return schema.slice(start, schema.indexOf('\n}', start));
};

test('numbered attempt runs backfill legacy attempts and events', () => {
  const run = model('ExamAttemptRun');
  const event = model('ExamAttemptRunEvent');

  assert.match(run, /attemptNumber\s+Int\s+@default\(1\)/);
  assert.match(run, /@@unique\(\[examId, studentId, attemptNumber\]\)/);
  assert.match(run, /earnedScore\s+Decimal/);
  assert.match(event, /attemptRunId\s+String/);
  assert.match(schema, /attemptRuns\s+ExamAttemptRun\[\]/);

  assert.match(
    migration,
    /SELECT[\s\S]*"studentId", 1, "answers"[\s\S]*FROM "exam_attempts"/,
  );
  assert.match(
    migration,
    /SELECT "id", "attemptId", "type", "createdAt" FROM "exam_attempt_events"/,
  );
  assert.ok(migration.includes('attempt ledger backfill count mismatch'));
  assert.ok(migration.includes('CREATE TRIGGER "exam_attempts_sync_run"'));
  assert.ok(
    migration.includes('CREATE TRIGGER "exam_attempt_events_sync_run"'),
  );
  assert.ok(migration.includes('ON CONFLICT ("id") DO UPDATE SET'));
  assert.ok(migration.includes("IF TG_OP = 'DELETE' THEN"));
  assert.doesNotMatch(migration, /DROP\s+(TABLE|COLUMN|TYPE)|ALTER\s+COLUMN/i);
});

test('retake policy defaults preserve single-attempt legacy exams', () => {
  assert.ok(schema.includes('enum AttemptResultPolicy {'));
  const exam = schema.slice(
    schema.indexOf('model Exam {'),
    schema.indexOf('\n}', schema.indexOf('model Exam {')),
  );
  assert.match(exam, /maxAttempts\s+Int\s+@default\(1\)/);
  assert.match(
    exam,
    /attemptResultPolicy\s+AttemptResultPolicy\s+@default\(HIGHEST\)/,
  );
  assert.ok(
    retakePolicyMigration.includes(
      'ADD COLUMN "maxAttempts" INTEGER NOT NULL DEFAULT 1',
    ),
  );
  assert.ok(retakePolicyMigration.includes("DEFAULT 'HIGHEST'"));
  assert.ok(
    retakePolicyMigration.includes(
      'CHECK ("maxAttempts" BETWEEN 1 AND 10)',
    ),
  );
  assert.doesNotMatch(
    retakePolicyMigration,
    /DROP\s+(TABLE|COLUMN|TYPE)|ALTER\s+COLUMN/i,
  );
});
