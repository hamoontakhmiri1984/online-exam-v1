import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { prisma } from '../src/lib/prisma';
import reporting from '../src/routes/admin/reporting.routes';
import { unavailable } from './helpers/serviceGuard';

after(async () => {
  await prisma.$disconnect();
});

test('reporting includes every run and applies each exam result policy once per student', async (t) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return unavailable(t, 'Postgres unavailable');
  }

  const app = express();
  app.use(reporting);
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
  let instructorId: string | undefined;
  let studentId: string | undefined;
  const examIds: string[] = [];

  try {
    const instructor = await prisma.user.create({
      data: { email: `${prefix}-instructor@example.test`, role: 'Instructor' },
    });
    instructorId = instructor.id;
    const student = await prisma.user.create({
      data: { email: `${prefix}-student@example.test`, role: 'Student' },
    });
    studentId = student.id;

    const policies = [
      { policy: 'HIGHEST' as const, scores: [6, 9] },
      { policy: 'LATEST' as const, scores: [9, 6] },
      { policy: 'AVERAGE' as const, scores: [6, 9] },
    ];
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60_000);

    for (const { policy, scores } of policies) {
      const exam = await prisma.exam.create({
        data: {
          instructorId,
          title: `${prefix}-${policy}`,
          category: 'test',
          scheduledAt: now,
          durationMinutes: 30,
          maxAttempts: 2,
          attemptResultPolicy: policy,
        },
      });
      examIds.push(exam.id);

      for (let index = 0; index < scores.length; index++) {
        const score = scores[index];
        assert.notEqual(score, undefined);
        await prisma.examAttemptRun.create({
          data: {
            examId: exam.id,
            studentId,
            attemptNumber: index + 1,
            answers: [],
            correctCount: score,
            earnedScore: score,
            totalQuestions: 10,
            startedAt: new Date(now.getTime() + index * 1000),
            finishedAt: new Date(now.getTime() + index * 1000),
            expiresAt,
          },
        });
      }
    }

    const summaryResponse = await request(
      `/summary?days=7&instructorId=${instructorId}`,
    );
    assert.equal(
      summaryResponse.status,
      200,
      await summaryResponse.clone().text(),
    );
    const summary = await summaryResponse.json();
    assert.equal(summary.started, 6);
    assert.equal(summary.completed, 6);
    assert.equal(summary.average, 75);

    const attemptsResponse = await request(
      `/attempts?days=7&instructorId=${instructorId}&pageSize=20`,
    );
    assert.equal(attemptsResponse.status, 200);
    const attempts = await attemptsResponse.json();
    assert.equal(attempts.total, 6);
    assert.equal(attempts.items.length, 6);
    assert.equal(
      new Set(attempts.items.map((item: { student: { id: string } }) => item.student.id)).size,
      1,
    );
  } finally {
    if (examIds.length > 0) {
      await prisma.examAttemptRun.deleteMany({
        where: { examId: { in: examIds } },
      });
      await prisma.exam.deleteMany({ where: { id: { in: examIds } } });
    }
    if (studentId) await prisma.user.delete({ where: { id: studentId } });
    if (instructorId)
      await prisma.user.delete({ where: { id: instructorId } });
  }
});
