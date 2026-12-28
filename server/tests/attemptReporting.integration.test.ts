import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';

import { prisma } from '../src/lib/prisma';
import { reportRange } from '../src/lib/adminReportQuery';
import instructorDetail from '../src/routes/admin/instructorDetail.routes';
import reporting from '../src/routes/admin/reporting.routes';
import { unavailable } from './helpers/serviceGuard';

after(async () => {
  await prisma.$disconnect();
});

test('reporting counts every run and dates policy-based averages by the effective result', async (t) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return unavailable(t, 'Postgres unavailable');
  }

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
  const request = (path: string) =>
    fetch(`http://127.0.0.1:${address.port}${path}`);
  const prefix = `attempt-report-${crypto.randomUUID()}`;
  const reportWindow = reportRange({ days: '7' });
  const firstAttemptAt = new Date(reportWindow.start.getTime() - 60_000);
  const secondAttemptAt = new Date(reportWindow.start.getTime() + 60_000);
  const thirdAttemptAt = new Date();
  const userIds: string[] = [];
  const examIds: string[] = [];

  try {
    const instructor = await prisma.user.create({
      data: {
        email: `${prefix}-instructor@example.test`,
        role: 'Instructor',
      },
    });
    userIds.push(instructor.id);

    const student = await prisma.user.create({
      data: { email: `${prefix}-student@example.test`, role: 'Student' },
    });
    userIds.push(student.id);

    const policies = [
      { policy: 'HIGHEST' as const },
      { policy: 'LATEST' as const },
      { policy: 'AVERAGE' as const },
    ];
    const unfinishedExpiresAt = new Date(
      thirdAttemptAt.getTime() + 60 * 60_000,
    );

    for (const { policy } of policies) {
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
          expiresAt: new Date(firstAttemptAt.getTime() + 60 * 60_000),
        },
      });

      // Retakes are written directly to the append-only run ledger.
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
          expiresAt: new Date(secondAttemptAt.getTime() + 60 * 60_000),
        },
      });
      await prisma.examAttemptRun.create({
        data: {
          examId: exam.id,
          studentId: student.id,
          attemptNumber: 3,
          answers: [],
          correctCount: 0,
          earnedScore: 0,
          totalQuestions: 10,
          startedAt: thirdAttemptAt,
          finishedAt: null,
          expiresAt: unfinishedExpiresAt,
        },
      });
    }

    const summaryResponse = await request(
      `/summary?days=7&instructorId=${instructor.id}`,
    );
    assert.equal(
      summaryResponse.status,
      200,
      await summaryResponse.clone().text(),
    );
    const summary = await summaryResponse.json();

    // In-range activity includes runs 2 and 3; only run 2 is completed.
    assert.equal(summary.started, 6);
    assert.equal(summary.completed, 3);
    assert.equal(
      summary.series.reduce(
        (count: number, row: { completed: number }) =>
          count + row.completed,
        0,
      ),
      3,
    );

    // HIGHEST's effective run finished before the range and is excluded.
    // LATEST is 60%; AVERAGE is 75%, dated at its latest finished run.
    assert.equal(summary.average, 67.5);

    const reportAttemptsResponse = await request(
      `/attempts?days=7&instructorId=${instructor.id}&pageSize=20`,
    );
    assert.equal(reportAttemptsResponse.status, 200);
    const reportAttempts = await reportAttemptsResponse.json();
    assert.equal(reportAttempts.total, 3);
    assert.equal(reportAttempts.items.length, 3);
    assert.ok(
      reportAttempts.items.every(
        (item: { attemptNumber: number }) => item.attemptNumber === 2,
      ),
    );

    // Instructor result history includes all runs, including the unfinished third run.
    const instructorResultsResponse = await request(
      `/instructors/${instructor.id}/results?pageSize=20`,
    );
    assert.equal(
      instructorResultsResponse.status,
      200,
      await instructorResultsResponse.clone().text(),
    );
    const instructorResults = await instructorResultsResponse.json();
    assert.equal(instructorResults.total, 9);
    assert.equal(instructorResults.items.length, 9);
    assert.deepEqual(
      instructorResults.items
        .map((item: { attemptNumber: number }) => item.attemptNumber)
        .sort(),
      [1, 1, 1, 2, 2, 2, 3, 3, 3],
    );
    assert.equal(
      instructorResults.items.filter(
        (item: { finishedAt: Date | null }) => item.finishedAt === null,
      ).length,
      3,
    );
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
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
});
