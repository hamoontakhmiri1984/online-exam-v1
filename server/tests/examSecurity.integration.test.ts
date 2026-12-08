import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import { prisma } from '../src/lib/prisma';
import { redis } from '../src/lib/redis';
import { rateLimitRedis } from '../src/lib/rateLimitRedis';
import { waitForRedis } from '../src/lib/redisConnection';
import { issueTokenPair, signResetTicket } from '../src/lib/authTokens';
import { isSessionValid, revokeSession } from '../src/lib/session';
import { resetPassword } from '../src/routes/auth/password/password.service';
import { verifyPassword } from '../src/lib/password';
import questions from '../src/routes/questions';
import attempts from '../src/routes/examAttempts';
import { errorHandler } from '../src/middleware/errorHandler';
import { unavailable } from './helpers/serviceGuard';

let ready = false;
let server: Server;
let base: string;
const userIds: string[] = [];
const examIds: string[] = [];
const groupIds: string[] = [];
const defaultClientIds = new Map<string, string>();
function defaultClientId(examId: string): string {
  let id = defaultClientIds.get(examId);
  if (!id) {
    id = randomUUID();
    defaultClientIds.set(examId, id);
  }
  return id;
}
before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    await Promise.all([waitForRedis(redis), waitForRedis(rateLimitRedis)]);
    ready = true;
  } catch {
    return;
  }
  const app = express();
  app.use(express.json());
  app.use('/exams/:examId/questions', questions);
  app.use('/exams/:examId/attempts', attempts);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => {
  if (server)
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  if (ready) {
    await prisma.examAttempt.deleteMany({ where: { examId: { in: examIds } } });
    await prisma.exam.deleteMany({ where: { id: { in: examIds } } });
    await prisma.group.deleteMany({ where: { id: { in: groupIds } } });
    for (const id of userIds) await revokeSession(id);
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await prisma.$disconnect();
  if (redis.isOpen) redis.destroy();
  if (rateLimitRedis.isOpen) rateLimitRedis.destroy();
});
async function user(role: 'Student' | 'Instructor' | 'SuperAdmin') {
  const value = await prisma.user.create({
    data: {
      email: `security-${randomUUID()}@example.test`,
      role,
      emailVerifiedAt: new Date(),
    },
  });
  userIds.push(value.id);
  return { ...value, ...(await issueTokenPair(value.id, role)) };
}
async function fixture() {
  const teacher = await user('Instructor'),
    student = await user('Student');
  const group = await prisma.group.create({
    data: {
      name: 'security',
      category: 'test',
      joinCode: randomUUID(),
      instructorId: teacher.id,
      students: { connect: { id: student.id } },
    },
  });
  groupIds.push(group.id);
  const exam = await prisma.exam.create({
    data: {
      title: 'Security integration',
      category: 'test',
      scheduledAt: new Date(Date.now() - 60000),
      durationMinutes: 30,
      status: 'Published',
      allowReview: true,
      instructorId: teacher.id,
      groups: { connect: { id: group.id } },
    },
  });
  examIds.push(exam.id);
  const question = await prisma.examQuestion.create({
    data: {
      examId: exam.id,
      order: 0,
      textSnapshot: 'Question',
      optionsSnapshot: ['A', 'B'],
      correctIndexSnapshot: 1,
    },
  });
  return { teacher, student, exam, question };
}
async function request(
  examId: string,
  path: string,
  token?: string,
  method = 'GET',
  body?: unknown,
  clientId?: string,
) {
  const response = await fetch(`${base}/exams/${examId}/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(token
        ? { 'X-Exam-Client': clientId ?? defaultClientId(examId) }
        : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

test('HTTP permissions and answer key: guest, unrelated users, owner, admin, active/finished/review-disabled student', async (t) => {
  if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');
  const f = await fixture(),
    outsider = await user('Student'),
    otherTeacher = await user('Instructor'),
    admin = await user('SuperAdmin');
  assert.equal((await request(f.exam.id, 'questions')).status, 401);
  for (const actor of [outsider, otherTeacher]) {
    assert.equal(
      (await request(f.exam.id, 'questions', actor.accessToken)).status,
      403,
    );
    assert.equal(
      (await request(f.exam.id, 'attempts', actor.accessToken)).status,
      403,
    );
  }
  for (const actor of [f.teacher, admin])
    assert.equal(
      (await request(f.exam.id, 'questions', actor.accessToken)).body[0]
        .correctOptionIndex,
      1,
    );
  assert.deepEqual(
    (await request(f.exam.id, 'questions', f.student.accessToken)).body,
    [],
  );
  assert.equal(
    (
      await request(
        f.exam.id,
        'attempts/start',
        f.student.accessToken,
        'POST',
        {},
      )
    ).status,
    201,
  );
  const hidden = async () => {
    const r = await request(f.exam.id, 'questions', f.student.accessToken);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 1);
    assert.deepEqual(Object.keys(r.body[0]).sort(), [
      'examId',
      'id',
      'options',
      'text',
      'type',
    ]);
  };
  await hidden();
  assert.equal(
    (
      await request(f.exam.id, 'questions', f.student.accessToken, 'POST', {
        text: 'hack',
        options: ['a', 'b'],
        correctOptionIndex: 0,
      })
    ).status,
    403,
  );
  const displayedQuestion = (
    await request(f.exam.id, 'questions', f.student.accessToken)
  ).body[0];
  const answers = {
    [f.question.id]: displayedQuestion.options.indexOf('B'),
  };
  assert.equal(
    (
      await request(
        f.exam.id,
        'attempts/events',
        f.student.accessToken,
        'POST',
        { type: 'TAB_HIDDEN' },
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await request(
        f.exam.id,
        'attempts/events',
        f.student.accessToken,
        'POST',
        { type: 'FULLSCREEN_EXIT' },
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await request(
        f.exam.id,
        'attempts/events',
        f.student.accessToken,
        'POST',
        { type: 'WINDOW_BLUR' },
      )
    ).status,
    201,
  );
  for (const type of ['COPY_ATTEMPT', 'PASTE_ATTEMPT'] as const) {
    assert.equal(
      (
        await request(
          f.exam.id,
          'attempts/events',
          f.student.accessToken,
          'POST',
          { type },
        )
      ).status,
      201,
    );
  }
  assert.equal(
    (
      await request(
        f.exam.id,
        'attempts/finish',
        f.student.accessToken,
        'POST',
        { answers },
      )
    ).status,
    200,
  );
  const instructorAttempts = await request(
    f.exam.id,
    'attempts',
    f.teacher.accessToken,
  );
  assert.equal(instructorAttempts.body[0].tabSwitchCount, 1);
  assert.equal(instructorAttempts.body[0].tabSwitches.length, 1);
  assert.equal(instructorAttempts.body[0].fullscreenExitCount, 1);
  assert.equal(instructorAttempts.body[0].fullscreenExits.length, 1);
  assert.equal(instructorAttempts.body[0].windowBlurCount, 1);
  assert.equal(instructorAttempts.body[0].windowBlurs.length, 1);
  assert.equal(instructorAttempts.body[0].copyAttemptCount, 1);
  assert.equal(instructorAttempts.body[0].copyAttempts.length, 1);
  assert.equal(instructorAttempts.body[0].pasteAttemptCount, 1);
  assert.equal(instructorAttempts.body[0].pasteAttempts.length, 1);
  await hidden(); // Finishing early must not reveal answers to other candidates.
  await prisma.exam.update({
    where: { id: f.exam.id },
    data: { scheduledAt: new Date(Date.now() - 3600000) },
  });
  const released = (
    await request(f.exam.id, 'questions', f.student.accessToken)
  ).body[0];
  assert.equal(released.options[released.correctOptionIndex], 'B');
  await prisma.exam.update({
    where: { id: f.exam.id },
    data: { allowReview: false },
  });
  await hidden();
  assert.equal(
    (await request(f.exam.id, 'attempts/me', f.student.accessToken)).body
      .answers,
    undefined,
  );
});
test('HTTP bank import response includes typed answer keys in the created snapshot', async (t) => {
  if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');
  const f = await fixture();
  const bank = await prisma.questionBank.create({
    data: {
      name: 'typed-bank-import',
      category: 'test',
      instructorId: f.teacher.id,
    },
  });
  const sourceQuestion = await prisma.question.create({
    data: {
      bankId: bank.id,
      text: 'Select all correct options',
      options: ['A', 'B', 'C'],
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 2],
      type: 'MULTI',
    },
  });

  const response = await request(
    f.exam.id,
    'questions/from-bank',
    f.teacher.accessToken,
    'POST',
    { questionIds: [sourceQuestion.id] },
  );

  assert.equal(response.status, 201);
  assert.equal(response.body[0].type, 'MULTI');
  assert.equal(response.body[0].correctOptionIndex, 0);
  assert.deepEqual(response.body[0].correctOptionIndexes, [0, 2]);
});

test('student receives question type before review and all correct indexes only after the answer key is released', async (t) => {
  if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');
  const f = await fixture();
  const question = await prisma.examQuestion.create({
    data: {
      examId: f.exam.id,
      order: 1,
      textSnapshot: 'Select all correct options',
      optionsSnapshot: ['A', 'B', 'C'],
      typeSnapshot: 'MULTI',
      correctIndexSnapshot: 2,
      correctOptionIndexesSnapshot: [0, 2],
    },
  });
  const startedAt = new Date();
  const attempt = await prisma.examAttempt.create({
    data: {
      examId: f.exam.id,
      studentId: f.student.id,
      answers: {},
      correctCount: 0,
      totalQuestions: 2,
      startedAt,
      expiresAt: new Date(startedAt.getTime() + 30 * 60_000),
      shuffleSeed: 'multi-answer-release-test',
    },
  });

  const hidden = await request(f.exam.id, 'questions', f.student.accessToken);
  assert.equal(hidden.status, 200);
  const hiddenQuestion = hidden.body.find(
    (item: { id: string }) => item.id === question.id,
  );
  assert.equal(hiddenQuestion.type, 'MULTI');
  assert.equal('correctOptionIndex' in hiddenQuestion, false);
  assert.equal('correctOptionIndexes' in hiddenQuestion, false);

  await prisma.examAttempt.update({
    where: { id: attempt.id },
    data: { finishedAt: new Date() },
  });
  await prisma.exam.update({
    where: { id: f.exam.id },
    data: { scheduledAt: new Date(Date.now() - 60 * 60_000) },
  });

  const released = await request(f.exam.id, 'questions', f.student.accessToken);
  const releasedQuestion = released.body.find(
    (item: { id: string }) => item.id === question.id,
  );
  assert.equal(releasedQuestion.type, 'MULTI');
  assert.equal(
    releasedQuestion.options[releasedQuestion.correctOptionIndex],
    'C',
  );
  assert.deepEqual(
    releasedQuestion.correctOptionIndexes
      .map((index: number) => releasedQuestion.options[index])
      .sort(),
    ['A', 'C'],
  );
});

test('server refuses a second exam browser while allowing the original browser to resume', async (t) => {
  if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');
  const f = await fixture();
  const a = randomUUID();
  const b = randomUUID();
  const token = f.student.accessToken;
  assert.equal(
    (await request(f.exam.id, 'attempts/start', token, 'POST', {}, a)).status,
    201,
  );
  assert.equal(
    (await request(f.exam.id, 'attempts/start', token, 'POST', {}, a)).status,
    200,
  );
  assert.equal(
    (await request(f.exam.id, 'attempts/start', token, 'POST', {}, b)).status,
    409,
  );
  assert.equal(
    (await request(f.exam.id, 'attempts/me', token, 'GET', undefined, b))
      .status,
    409,
  );
  assert.equal(
    (
      await request(
        f.exam.id,
        'attempts/answers',
        token,
        'PATCH',
        { answers: {}, revision: 1 },
        b,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await request(
        f.exam.id,
        'attempts/events',
        token,
        'POST',
        { type: 'TAB_HIDDEN' },
        a,
      )
    ).status,
    201,
  );
  assert.equal(
    (await request(f.exam.id, 'attempts/me', token, 'GET', undefined, a))
      .status,
    200,
  );
});

test('HTTP autosave/submit races preserve final answers, ignore stale revisions and make duplicate finish idempotent', async (t) => {
  if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');
  for (let round = 0; round < 5; round++) {
    const f = await fixture(),
      token = f.student.accessToken;
    await request(f.exam.id, 'attempts/start', token, 'POST', {});
    const displayedQuestion = (await request(f.exam.id, 'questions', token))
      .body[0];
    const correctDisplayedIndex = displayedQuestion.options.indexOf('B');
    const finalAnswers = { [f.question.id]: correctDisplayedIndex };
    const staleAnswers = {
      [f.question.id]: correctDisplayedIndex === 0 ? 1 : 0,
    };
    assert.equal(
      (
        await request(f.exam.id, 'attempts/answers', token, 'PATCH', {
          answers: finalAnswers,
          revision: 20,
        })
      ).body.saved,
      true,
    );
    assert.equal(
      (
        await request(f.exam.id, 'attempts/answers', token, 'PATCH', {
          answers: staleAnswers,
          revision: 19,
        })
      ).body.saved,
      false,
    );
    const responses = await Promise.all([
      request(f.exam.id, 'attempts/answers', token, 'PATCH', {
        answers: staleAnswers,
        revision: 21,
      }),
      request(f.exam.id, 'attempts/finish', token, 'POST', {
        answers: finalAnswers,
      }),
      request(f.exam.id, 'attempts/finish', token, 'POST', {
        answers: finalAnswers,
      }),
    ]);
    assert.ok([200, 409].includes(responses[0].status));
    assert.equal(responses[1].status, 200);
    assert.equal(responses[2].status, 200);
    const row = await prisma.examAttempt.findUniqueOrThrow({
      where: {
        examId_studentId: { examId: f.exam.id, studentId: f.student.id },
      },
    });
    assert.deepEqual(row.answers, finalAnswers);
    assert.equal(row.correctCount, 1);
    assert.ok(row.finishedAt);
    assert.equal(
      (
        await request(f.exam.id, 'attempts/answers', token, 'PATCH', {
          answers: staleAnswers,
          revision: 99,
        })
      ).status,
      409,
    );
    const repeated = await request(
      f.exam.id,
      'attempts/finish',
      token,
      'POST',
      { answers: staleAnswers },
    );
    assert.equal(repeated.body.correctCount, 1);
    assert.deepEqual(repeated.body.answers, finalAnswers);
  }
});

test('HTTP attempt start rate limit caps repeated starts per student and exam', async (t) => {
  if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');

  const f = await fixture();
  const statuses: number[] = [];
  for (let index = 0; index < 6; index++) {
    const result = await request(
      f.exam.id,
      'attempts/start',
      f.student.accessToken,
      'POST',
      {},
    );
    statuses.push(result.status);
  }

  assert.deepEqual(statuses, [201, 200, 200, 200, 200, 429]);
});

test('Password reset ticket is single-use under concurrency and revokes the existing session', async (t) => {
  if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');
  const actor = await user('Student');
  const ticket = await signResetTicket(actor.id);
  const passwords = ['Correct-password-A-123', 'Correct-password-B-123'];
  const results = await Promise.allSettled(
    passwords.map((p) => resetPassword(ticket, p)),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const winner = results.findIndex((r) => r.status === 'fulfilled');
  const row = await prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
  assert.ok(await verifyPassword(passwords[winner], row.passwordHash!));
  assert.equal(await isSessionValid(actor.id, actor.sid), false);
  await assert.rejects(resetPassword(ticket, 'Another-password-123'));
  await assert.rejects(
    resetPassword(actor.accessToken, 'Another-password-123'),
  );
});
