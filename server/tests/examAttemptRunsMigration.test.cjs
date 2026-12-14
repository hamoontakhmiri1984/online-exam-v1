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

const model = (name) => {
  const start = schema.indexOf(`model ${name} {`);
  assert.notEqual(start, -1);
  return schema.slice(start, schema.indexOf('\n}', start));
};

test('numbered attempt runs and events are additive and backfill existing history', () => {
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
  assert.doesNotMatch(migration, /DROP\s+(TABLE|COLUMN|TYPE)|ALTER\s+COLUMN/i);
});
