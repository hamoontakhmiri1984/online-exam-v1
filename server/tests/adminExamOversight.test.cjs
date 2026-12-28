const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const express = require('express');

async function withApi(t, run) {
  const src = path.resolve(__dirname, '../src');
  const calls = [];
  calls.dashboard = { queries: [] };
  const exam = {
    id: 'examA',
    instructorId: 'A',
    title: 'Exam A',
    category: 'General',
    scheduledAt: new Date('2030-01-01'),
    durationMinutes: 30,
    allowReview: true,
    multiAnswerScoring: 'ALL_OR_NOTHING',
    negativeMarkingPenalty: { toNumber: () => 0 },
    status: 'Published',
    groups: [{ id: 'gA' }],
    _count: { attempts: 3 },
    instructor: { id: 'A', name: null, username: 'teacherA' },
  };
  const blocked = () => {
    throw new Error('Unexpected write');
  };
  const doubles = {
    'lib/prisma.ts': {
      prisma: {
        exam: {
          findMany: async (args) => {
            calls.push(args);
            return [exam];
          },
          create: blocked,
          update: blocked,
          delete: blocked,
        },
        $queryRaw: async (query) => {
          calls.dashboard.queries.push(query);
          const statement = query.sql ?? query.text ?? '';
          if (statement.includes('COUNT(DISTINCT')) {
            return [{ examId: 'examA', participants: 3 }];
          }
          return [
            {
              month: new Date('2026-10-01T00:00:00.000Z'),
              averageScore: 80,
              attemptCount: 3,
            },
          ];
        },
        user: {
          findUnique: async ({ where }) => ({
            role: where.id === 'A' ? 'Instructor' : where.id,
            approvalStatus: 'Approved',
          }),
        },
      },
    },
    'lib/jwt.ts': {
      verifyAccessToken: (token) => {
        const [role, sub] = token.split(':');
        return { role, sub, sid: 'sid' };
      },
    },
    'lib/session.ts': { isSessionValid: async () => true },
    'lib/quota.ts': {},
    'lib/examLock.ts': {},
    // This route-level test focuses on authorization and aggregate scope.
    // Avoid loading the real Redis/Prisma-backed snapshot cache in its VM.
    'lib/examQuestionSnapshot.ts': {
      getExamQuestionSnapshot: async () => [],
      invalidateExamQuestionSnapshot: async () => {},
    },
  };
  const cache = new Map();
  function load(file) {
    const key = path.relative(src, file).split(path.sep).join('/');
    if (doubles[key]) return doubles[key];
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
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
        console,
        Date,
        require: (name) =>
          name.startsWith('.')
            ? load(path.resolve(path.dirname(file), `${name}.ts`))
            : require(name),
      },
      { filename: file },
    );
    return module.exports;
  }
  const app = express();
  app.use(express.json());
  app.use(
    '/exams',
    load(path.join(src, 'routes/exams/exams.routes.ts')).default,
  );
  app.use(
    '/exams/:examId/questions',
    load(path.join(src, 'routes/questions.ts')).default,
  );
  app.use((err, _req, res, _next) =>
    res.status(err.statusCode || 500).json({ error: err.message }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const request = (role, url = '/exams', method = 'GET') =>
    fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method,
      headers: role
        ? {
            Authorization: `Bearer ${role}:${
              role === 'Instructor' ? 'A' : role
            }`,
          }
        : {},
    });
  await run(request, calls);
}
test('HTTP exam oversight: teacher identity is selected and exposed only to SuperAdmin', (t) =>
  withApi(t, async (request, calls) => {
    for (const role of ['SuperAdmin', 'Instructor', 'Student']) {
      const response = await request(role);
      assert.equal(response.status, 200);
      const [exam] = await response.json();
      assert.equal(exam.participants, 3);
      assert.equal(Object.hasOwn(exam, 'instructor'), role === 'SuperAdmin');
      assert.equal(
        Object.hasOwn(calls.at(-1).include, 'instructor'),
        role === 'SuperAdmin',
      );
      if (role === 'SuperAdmin') {
        assert.deepEqual(exam.instructor, {
          id: 'A',
          name: null,
          username: 'teacherA',
        });
      }
      if (role === 'Instructor') {
        assert.equal(calls.at(-1).where.instructorId, 'A');
      }
      if (role === 'Student') {
        assert.equal(
          calls.at(-1).where.groups.some.students.some.id,
          'Student',
        );
      }
    }
    assert.equal((await request(null)).status, 401);
  }));

test('HTTP exam oversight: SuperAdmin cannot create, change, publish, delete or import questions', (t) =>
  withApi(t, async (request) => {
    const paths = [
      ['POST', '/exams'],
      ['PUT', '/exams/e'],
      ['DELETE', '/exams/e'],
      ['POST', '/exams/e/publish'],
      ['POST', '/exams/e/unpublish'],
      ['POST', '/exams/e/questions'],
      ['POST', '/exams/e/questions/bulk'],
      ['PUT', '/exams/e/questions/q'],
      ['DELETE', '/exams/e/questions/q'],
      ['POST', '/exams/e/questions/from-bank'],
    ];
    for (const [method, url] of paths) {
      assert.equal(
        (await request('SuperAdmin', url, method)).status,
        403,
        `${method} ${url}`,
      );
    }
  }));

test('HTTP dashboard attempts: returns only scoped aggregate metrics', (t) =>
  withApi(t, async (request, calls) => {
    const response = await request('Instructor', '/exams/dashboard-attempts');
    const responseBody = await response.text();
    assert.equal(response.status, 200, responseBody);
    const summary = JSON.parse(responseBody);
    assert.deepEqual(summary, {
      completedAttemptCount: 3,
      averageScorePercent: 80,
      participantsByExam: [{ examId: 'examA', participants: 3 }],
      monthlyProgress: [
        {
          month: '2026-10-01T00:00:00.000Z',
          averageScore: 80,
        },
      ],
    });

    assert.equal(calls.dashboard.queries.length, 2);
    await t.test(
      'participant aggregate reads run records and counts each student once',
      () => {
        const query = calls.dashboard.queries[0].sql;
        assert.match(query, /FROM "exam_attempt_runs"/);
        assert.match(query, /COUNT\\(DISTINCT "studentId"\\)/);
      },
    );
    await t.test(
      'completed activity counts every finished run and score average uses exam policy',
      () => {
        const query = calls.dashboard.queries[1].sql;
        assert.match(query, /FROM "exam_attempt_runs"/);
        assert.match(query, /COUNT\\(\\*\\)/);
        assert.match(query, /"attemptNumber"/);
        assert.match(query, /"attemptResultPolicy"/);
      },
    );
    assert.ok(
      calls.dashboard.queries.every(
        (query) => !query.values.includes('Instructor'),
      ),
    );
  }));

test('HTTP dashboard attempts: student scope remains limited to approved groups and own attempts', (t) =>
  withApi(t, async (request, calls) => {
    const response = await request('Student', '/exams/dashboard-attempts');
    const responseBody = await response.text();
    assert.equal(response.status, 200, responseBody);
    const summary = JSON.parse(responseBody);
    assert.equal(summary.completedAttemptCount, 2);
    assert.equal(calls.dashboard.queries.length, 2);
    assert.ok(
      calls.dashboard.queries.every((query) =>
        query.sql.includes('"studentId" ='),
      ),
    );
    assert.ok(
      calls.dashboard.queries.every((query) =>
        query.values.includes('Student'),
      ),
    );
    const scope = calls.at(-1);
    assert.equal(scope.where.status, 'Published');
    assert.equal(scope.where.groups.some.approvalStatus, 'Approved');
    assert.equal(scope.where.groups.some.students.some.id, 'Student');
  }));
