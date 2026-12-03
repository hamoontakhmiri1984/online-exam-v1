const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadQuota() {
  const filename = path.join(__dirname, '../src/lib/quota.ts');
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  vm.runInNewContext(
    code,
    {
      module,
      exports: module.exports,
      require(name) {
        const mocks = {
          './prisma': { prisma: {} },
          './plans': { getPlan: () => ({}) },
          './subscriptions': {
            getCurrentSubscription: async () => ({ planId: 'gold' }),
            isSubscriptionExpired: () => false,
          },
          './instructorLock': { lockInstructorForUpdate: async () => {} },
          './errors': { AppError: class AppError extends Error {} },
        };
        if (name in mocks) return mocks[name];
        throw new Error(`Unmocked import: ${name}`);
      },
      Date,
      Promise,
      Number,
      Math,
    },
    { filename },
  );

  return module.exports;
}

test('getInstructorUsage aggregates group and active-exam usage in the database', async () => {
  const { getInstructorUsage } = loadQuota();
  const calls = {
    groupCount: 0,
    groupFindMany: 0,
    activeExamQuery: 0,
    examFindMany: 0,
    bankCount: 0,
    localQuestionCount: 0,
    handoutCount: 0,
    query: '',
  };

  const db = {
    group: {
      count: async (args) => {
        calls.groupCount++;
        assert.equal(args.where.instructorId, 'teacher-1');
        return 2;
      },
      findMany: async () => {
        calls.groupFindMany++;
        throw new Error('unbounded group fetch must not be used');
      },
    },
    $queryRaw: async (strings, ...values) => {
      calls.activeExamQuery++;
      calls.query = strings.join('?');
      assert.equal(values[0], 'teacher-1');
      assert.ok(values[1] instanceof Date);
      return [{ count: 4n }];
    },
    exam: {
      findMany: async () => {
        calls.examFindMany++;
        throw new Error('unbounded exam fetch must not be used');
      },
    },
    question: {
      count: async () => {
        calls.bankCount++;
        return 7;
      },
    },
    examQuestion: {
      count: async () => {
        calls.localQuestionCount++;
        return 3;
      },
    },
    handout: {
      count: async () => {
        calls.handoutCount++;
        return 1;
      },
    },
  };

  const result = await getInstructorUsage('teacher-1', db);
  assert.equal(result.groups, 2);
  assert.equal(result.activeExams, 4);
  assert.equal(result.questions, 10);
  assert.equal(result.handouts, 1);
  assert.equal(calls.groupCount, 1);
  assert.equal(calls.groupFindMany, 0);
  assert.equal(calls.activeExamQuery, 1);
  assert.equal(calls.examFindMany, 0);
  assert.equal(calls.bankCount, 1);
  assert.equal(calls.localQuestionCount, 1);
  assert.equal(calls.handoutCount, 1);
  assert.ok(
    calls.query.includes(
      `"scheduledAt" + ("durationMinutes" * INTERVAL '1 minute')`,
    ),
  );
});
