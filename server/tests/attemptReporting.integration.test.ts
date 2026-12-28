import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';

import { prisma } from '../src/lib/prisma';
import { reportRange } from '../src/lib/adminReportQuery';
import adminDashboard from '../src/routes/admin/dashboard.routes';
import instructorDetail from '../src/routes/admin/instructorDetail.routes';
import reporting from '../src/routes/admin/reporting.routes';
import { unavailable } from './helpers/serviceGuard';

type ReportSummaryResponse = {
  started: number;
  completed: number;
  average: number | null;
  from: string;
  series: { day: string; completed: number; registered: number }[];
};

after(async () => {
  await prisma.$disconnect();
});

function expectedDays(start: Date, count: number) {
  return Array.from({ length: count }, (_, index) =>
    new Date(start.getTime() + index * 86_400_000 + 3.5 * 3_600_000)
      .toISOString()
      .slice(0, 10),
  );
}

function tehranDay(date: Date) {
  return new Date(date.getTime() + 3.5 * 3_600_000)
    .toISOString()
    .slice(0, 10);
}

function expectedDailyCounts(from: string, finishedAt: Date[]) {
  return expectedDays(new Date(from), 7).map((day) => ({
    day,
    completed: finishedAt.filter((date) => tehranDay(date) === day).length,
  }));
}

function createReportingApp() {
  const app = express();
  app.use(reporting);
  app.use('/instructors/:instructorId', instructorDetail);
  app.use(
    (
      err: { statusCode?: number; message: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(err.statusCode || 500).json({ error: err.message });
    },
  );
  return app;
}

async function startServer(
  t: { after: (fn: () => void | Promise<void>) => void },
  app: express.Express,
) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(
    () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  );
  const address = server.address() as { port: number };
  return (path: string) => fetch(`http://127.0.0.1:${address.port}${path}`);
}

test('retake-aware reporting', async (t) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return unavailable(t, 'Postgres unavailable');
  }

  // Capture the clock once so the fixture cannot cross a Tehran midnight
  // boundary.
  const now = new Date();
  const window = reportRange({ days: '7' }, now);
  const firstAttemptAt = new Date(
    window.start.getTime() - 2 * 86_400_000,
  );
  const secondAttemptAt = new Date(
    window.start.getTime() + 2 * 86_400_000 + 16 * 3_600_000,
  );
  const unfinishedStartedAt = new Date(now.getTime() - 30_000);
  const expiresAt = new Date(now.getTime() + 60 * 60_000);
  const prefix = `attempt-policy-${crypto.randomUUID()}`;
  const instructors: {
    id: string;
    policy: 'HIGHEST' | 'LATEST' | 'AVERAGE';
  }[] = [];
  const studentIds: string[] = [];
  const examIds: string[] = [];

  try {
    for (const policy of ['HIGHEST', 'LATEST', 'AVERAGE'] as const) {
      const instructor = await prisma.user.create({
        data: {
          email: `${prefix}-${policy}-instructor@example.test`,
          role: 'Instructor',
        },
      });
      const student = await prisma.user.create({
        data: {
          email: `${prefix}-${policy}-student@example.test`,
          role: 'Student',
        },
      });
      instructors.push({ id: instructor.id, policy });
      studentIds.push(student.id);

      const exam = await prisma.exam.create({
        data: {
          instructorId: instructor.id,
          title: `${prefix}-${policy}`,
          category: 'test',
          scheduledAt: firstAttemptAt,
          durationMinutes: 30,
          maxAttempts: 3,
          attemptResultPolicy: policy,
        },
      });
      examIds.push(exam.id);

      // Attempt 1 is written to the legacy table and mirrored by its trigger.
      await prisma.examAttempt.create({
        data: {
          examId: exam.id,
          studentId: student.id,
          answers: [],
          correctCount: 9,
          earnedScore: 9,
          totalQuestions: 10,
          startedAt: firstAttemptAt,
          finishedAt: firstAttemptAt,
          expiresAt,
        },
      });

      // Attempt 2 is a finished retake inside the reporting window.
      await prisma.examAttemptRun.create({
        data: {
          examId: exam.id,
          studentId: student.id,
          attemptNumber: 2,
          answers: [],
          correctCount: 6,
          earnedScore: 6,
          totalQuestions: 10,
          startedAt: secondAttemptAt,
          finishedAt: secondAttemptAt,
          expiresAt,
        },
      });

      // Attempt 3 contributes to activity, but never to the effective score.
      await prisma.examAttemptRun.create({
        data: {
          examId: exam.id,
          studentId: student.id,
          attemptNumber: 3,
          answers: [],
          correctCount: 0,
          earnedScore: 0,
          totalQuestions: 10,
          startedAt: unfinishedStartedAt,
          finishedAt: null,
          expiresAt,
        },
      });
    }

    const request = await startServer(t, createReportingApp());
    for (const { id, policy } of instructors) {
      await t.test(`${policy}: effective score`, async () => {
        const response = await request(
          `/summary?days=7&instructorId=${id}`,
        );
        assert.equal(response.status, 200, await response.clone().text());
        const summary = (await response.json()) as ReportSummaryResponse;
        const expectedAverage = {
          HIGHEST: null,
          LATEST: 60,
          AVERAGE: 75,
        }[policy];

        assert.equal(summary.average, expectedAverage);
      });
    }

    const latestInstructor = instructors.find(
      (item) => item.policy === 'LATEST',
    );
    assert.ok(latestInstructor);

    const latestResponse = await request(
      `/summary?days=7&instructorId=${latestInstructor.id}`,
    );
    assert.equal(
      latestResponse.status,
      200,
      await latestResponse.clone().text(),
    );
    const latestSummary =
      (await latestResponse.json()) as ReportSummaryResponse;

    await t.test('activity totals count every started and finished run', () => {
      assert.equal(latestSummary.started, 2);
      assert.equal(latestSummary.completed, 1);
    });

    await t.test(
      'daily series assigns the finished run to its Tehran date',
      () => {
      assert.deepEqual(
        latestSummary.series.map(({ day, completed }) => ({ day, completed })),
        expectedDailyCounts(latestSummary.from, [secondAttemptAt]),
      );
    });

    await t.test('attempt list includes the finished retake', async () => {
      const latestInstructor = instructors.find(
        (item) => item.policy === 'LATEST',
      );
      assert.ok(latestInstructor);

      const response = await request(
        `/attempts?days=7&instructorId=${latestInstructor.id}&pageSize=20`,
      );
      assert.equal(response.status, 200, await response.clone().text());
      const page = await response.json();

      assert.equal(page.total, 1);
      assert.equal(page.items.length, 1);
      assert.equal(page.items[0].attemptNumber, 2);
      assert.equal(page.items[0].earnedScore, 6);
    });

    await t.test('instructor history includes the unfinished run', async () => {
      const latestInstructor = instructors.find(
        (item) => item.policy === 'LATEST',
      );
      assert.ok(latestInstructor);

      const response = await request(
        `/instructors/${latestInstructor.id}/results?pageSize=20`,
      );
      assert.equal(response.status, 200, await response.clone().text());
      const page = await response.json();

      assert.equal(page.total, 3);
      assert.deepEqual(
        page.items
          .map((item: { attemptNumber: number }) => item.attemptNumber)
          .sort((a: number, b: number) => a - b),
        [1, 2, 3],
      );
      assert.equal(
        page.items.filter(
          (item: { finishedAt: string | null }) => item.finishedAt === null,
        ).length,
        1,
      );
    });
  } finally {
    if (examIds.length > 0) {
      await prisma.examAttemptRun.deleteMany({
        where: { examId: { in: examIds } },
      });
      await prisma.examAttempt.deleteMany({
        where: { examId: { in: examIds } },
      });
      await prisma.exam.deleteMany({ where: { id: { in: examIds } } });
    }
    await prisma.user.deleteMany({
      where: {
        id: { in: [...studentIds, ...instructors.map(({ id }) => id)] },
      },
    });
  }
});

test('retake scoring with two students', async (t) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return unavailable(t, 'Postgres unavailable');
  }

  // Capture the clock once. Both completed runs are safely inside the range.
  const now = new Date();
  const window = reportRange({ days: '7' }, now);
  const firstAttemptAt = new Date(
    window.start.getTime() + 2 * 86_400_000 + 16 * 3_600_000,
  );
  const secondAttemptAt = new Date(
    window.start.getTime() + 3 * 86_400_000 + 16 * 3_600_000,
  );
  const expiresAt = new Date(now.getTime() + 60 * 60_000);
  const prefix = `attempt-cohort-${crypto.randomUUID()}`;
  const userIds: string[] = [];
  let examId: string | undefined;

  try {
    const instructor = await prisma.user.create({
      data: { email: `${prefix}-instructor@example.test`, role: 'Instructor' },
    });
    userIds.push(instructor.id);
    const firstStudent = await prisma.user.create({
      data: { email: `${prefix}-first@example.test`, role: 'Student' },
    });
    const secondStudent = await prisma.user.create({
      data: { email: `${prefix}-second@example.test`, role: 'Student' },
    });
    userIds.push(firstStudent.id, secondStudent.id);

    const exam = await prisma.exam.create({
      data: {
        instructorId: instructor.id,
        title: prefix,
        category: 'test',
        scheduledAt: firstAttemptAt,
        durationMinutes: 30,
        maxAttempts: 2,
        attemptResultPolicy: 'HIGHEST',
      },
    });
    examId = exam.id;

    // First student: HIGHEST is attempt 1 (90%), not the later 60% run.
    await prisma.examAttempt.create({
      data: {
        examId: exam.id,
        studentId: firstStudent.id,
        answers: [],
        correctCount: 9,
        earnedScore: 9,
        totalQuestions: 10,
        startedAt: firstAttemptAt,
        finishedAt: firstAttemptAt,
        expiresAt,
      },
    });
    await prisma.examAttemptRun.create({
      data: {
        examId: exam.id,
        studentId: firstStudent.id,
        attemptNumber: 2,
        answers: [],
        correctCount: 6,
        earnedScore: 6,
        totalQuestions: 10,
        startedAt: secondAttemptAt,
        finishedAt: secondAttemptAt,
        expiresAt,
      },
    });

    // Second student has a different score history: 30%, then 70%.
    await prisma.examAttempt.create({
      data: {
        examId: exam.id,
        studentId: secondStudent.id,
        answers: [],
        correctCount: 3,
        earnedScore: 3,
        totalQuestions: 10,
        startedAt: firstAttemptAt,
        finishedAt: firstAttemptAt,
        expiresAt,
      },
    });
    await prisma.examAttemptRun.create({
      data: {
        examId: exam.id,
        studentId: secondStudent.id,
        attemptNumber: 2,
        answers: [],
        correctCount: 7,
        earnedScore: 7,
        totalQuestions: 10,
        startedAt: secondAttemptAt,
        finishedAt: secondAttemptAt,
        expiresAt,
      },
    });

    const request = await startServer(t, createReportingApp());
    const summaryResponse = await request(
      `/summary?days=7&instructorId=${instructor.id}`,
    );
    assert.equal(
      summaryResponse.status,
      200,
      await summaryResponse.clone().text(),
    );
    const summary = (await summaryResponse.json()) as ReportSummaryResponse;

    await t.test('HIGHEST average uses one selected result per student', () => {
      assert.equal(summary.average, 80);
    });

    await t.test(
      'daily series counts each finished run on its Tehran date',
      () => {
      assert.deepEqual(
        summary.series.map(({ day, completed }) => ({ day, completed })),
        expectedDailyCounts(summary.from, [
          firstAttemptAt,
          firstAttemptAt,
          secondAttemptAt,
          secondAttemptAt,
        ]),
      );
    });

    await t.test('activity totals count all four runs', () => {
      assert.equal(summary.started, 4);
      assert.equal(summary.completed, 4);
    });

    await t.test('attempt list returns both runs per student', async () => {
      const response = await request(
        `/attempts?days=7&instructorId=${instructor.id}&pageSize=20`,
      );
      assert.equal(response.status, 200, await response.clone().text());
      const page = await response.json();

      assert.equal(page.total, 4);
      assert.equal(page.items.length, 4);
      assert.deepEqual(
        page.items
          .map(
            (item: { student: { id: string }; attemptNumber: number }) =>
              `${item.student.id}:${item.attemptNumber}`,
          )
          .sort(),
        [
          `${firstStudent.id}:1`,
          `${firstStudent.id}:2`,
          `${secondStudent.id}:1`,
          `${secondStudent.id}:2`,
        ].sort(),
      );
    });
  } finally {
    if (examId) {
      await prisma.examAttemptRun.deleteMany({ where: { examId } });
      await prisma.examAttempt.deleteMany({ where: { examId } });
      await prisma.exam.delete({ where: { id: examId } });
    }
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
});

test('admin dashboard participant count', async (t) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return unavailable(t, 'Postgres unavailable');
  }

  // Capture the clock once; the exam is ordered first in the recent-exam list.
  const now = new Date();
  const firstStartedAt = new Date(now.getTime() - 60_000);
  const secondStartedAt = new Date(now.getTime() - 30_000);
  const expiresAt = new Date(now.getTime() + 60 * 60_000);
  const prefix = `admin-participants-${crypto.randomUUID()}`;
  const userIds: string[] = [];
  let examId: string | undefined;

  const app = express();
  app.use(adminDashboard);
  app.use(
    (
      err: { statusCode?: number; message: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(err.statusCode || 500).json({ error: err.message });
    },
  );

  const request = await startServer(t, app);

  try {
    const instructor = await prisma.user.create({
      data: {
        email: `${prefix}-instructor@example.test`,
        role: 'Instructor',
      },
    });
    const firstStudent = await prisma.user.create({
      data: { email: `${prefix}-first@example.test`, role: 'Student' },
    });
    const secondStudent = await prisma.user.create({
      data: { email: `${prefix}-second@example.test`, role: 'Student' },
    });
    userIds.push(instructor.id, firstStudent.id, secondStudent.id);

    const exam = await prisma.exam.create({
      data: {
        instructorId: instructor.id,
        title: prefix,
        category: 'test',
        scheduledAt: new Date('9999-12-31T00:00:00.000Z'),
        durationMinutes: 30,
        status: 'Published',
      },
    });
    examId = exam.id;

    // The legacy table holds one row for each student/exam pair.
    await prisma.examAttempt.create({
      data: {
        examId: exam.id,
        studentId: firstStudent.id,
        answers: [],
        correctCount: 1,
        earnedScore: 1,
        totalQuestions: 10,
        startedAt: firstStartedAt,
        finishedAt: firstStartedAt,
        expiresAt,
      },
    });
    await prisma.examAttempt.create({
      data: {
        examId: exam.id,
        studentId: secondStudent.id,
        answers: [],
        correctCount: 2,
        earnedScore: 2,
        totalQuestions: 10,
        startedAt: secondStartedAt,
        finishedAt: null,
        expiresAt,
      },
    });

    // Retakes must not inflate the participant count.
    await prisma.examAttemptRun.createMany({
      data: [
        {
          examId: exam.id,
          studentId: firstStudent.id,
          attemptNumber: 2,
          answers: [],
          correctCount: 3,
          earnedScore: 3,
          totalQuestions: 10,
          startedAt: secondStartedAt,
          finishedAt: secondStartedAt,
          expiresAt,
        },
        {
          examId: exam.id,
          studentId: firstStudent.id,
          attemptNumber: 3,
          answers: [],
          correctCount: 4,
          earnedScore: 4,
          totalQuestions: 10,
          startedAt: now,
          finishedAt: now,
          expiresAt,
        },
        {
          examId: exam.id,
          studentId: secondStudent.id,
          attemptNumber: 2,
          answers: [],
          correctCount: 5,
          earnedScore: 5,
          totalQuestions: 10,
          startedAt: now,
          finishedAt: now,
          expiresAt,
        },
      ],
    });

    await t.test(
      'legacy trigger and retakes create five run records',
      async () => {
      const runCount = await prisma.examAttemptRun.count({
        where: { examId: exam.id },
      });
      assert.equal(runCount, 5);
    });

    const response = await request('/');
    assert.equal(response.status, 200, await response.clone().text());
    const body = await response.json();
    const recentExam = body.recentExams.find(
      (item: { id: string }) => item.id === exam.id,
    );

    await t.test('participant count stays at two despite five runs', () => {
      assert.ok(recentExam);
      assert.equal(recentExam.participants, 2);
    });
  } finally {
    if (examId) {
      await prisma.examAttemptRun.deleteMany({ where: { examId } });
      await prisma.examAttempt.deleteMany({ where: { examId } });
      await prisma.exam.delete({ where: { id: examId } });
    }
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
});
