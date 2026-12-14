// تست یکپارچه‌ی چک عضویتِ گروه داخل تراکنشِ start روی *Postgres واقعی*.
// اجرا: `docker compose up -d postgres` + `npx prisma migrate deploy` و بعد
// `npm test`. اگه دیتابیس در دسترس نباشه تست‌ها skip می‌شن.
//
// سناریو: دانشجو با allowed=true (محاسبه‌شده قبل از تراکنش) وارد start می‌شه،
// ولی مدرس هم‌زمان گروه‌های آزمون رو عوض می‌کنه. reader بعد از گرفتن
// FOR SHARE باید نتیجه‌ی *بعد از commit* تغییر گروه رو ببینه (false)، نه مجوز کهنه.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { prisma } from '../src/lib/prisma';
import {
  isStudentInExamGroups,
  loadAccessibleExam,
  loadAccessibleExamForAttempt,
} from '../src/lib/examAccess';
import { lockExamForShare, withExamWriteLock } from '../src/lib/examLock';
import {
  finalizeAttempt,
  finalizeExpiredAttempts,
  FINISH_GRACE_MS,
} from '../src/lib/attemptFinalize';
import { unavailable } from './helpers/serviceGuard';

let dbAvailable = false;

before(async () => {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('db timeout')), 3000);
      }),
    ]);
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  } finally {
    clearTimeout(timer);
  }
});

after(async () => {
  await prisma.$disconnect().catch(() => undefined);
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function setup() {
  const s = crypto.randomUUID();
  const instructor = await prisma.user.create({
    data: { email: `start-test-i-${s}@example.test`, role: 'Instructor' },
  });
  const student = await prisma.user.create({
    data: { email: `start-test-s-${s}@example.test`, role: 'Student' },
  });
  const groupA = await prisma.group.create({
    data: {
      name: 'A',
      category: 'test',
      joinCode: `A-${s}`,
      instructorId: instructor.id,
      students: { connect: { id: student.id } },
    },
  });
  const groupB = await prisma.group.create({
    data: {
      name: 'B',
      category: 'test',
      joinCode: `B-${s}`,
      instructorId: instructor.id,
    },
  });
  const exam = await prisma.exam.create({
    data: {
      title: 'start-groups-test',
      category: 'test',
      scheduledAt: new Date(Date.now() - 60_000),
      durationMinutes: 30,
      status: 'Published',
      instructorId: instructor.id,
      groups: { connect: [{ id: groupA.id }] },
    },
  });
  return { instructor, student, groupA, groupB, exam };
}

async function cleanup(ctx: Awaited<ReturnType<typeof setup>>) {
  await prisma.exam.deleteMany({ where: { id: ctx.exam.id } });
  await prisma.group.deleteMany({
    where: { id: { in: [ctx.groupA.id, ctx.groupB.id] } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: [ctx.instructor.id, ctx.student.id] } },
  });
}

test('attempt access loader: narrow fields and original access rules', async (t) => {
  if (!dbAvailable) return unavailable(t, 'دیتابیس در دسترس نیست');
  const ctx = await setup();
  try {
    const memberAccess = await loadAccessibleExamForAttempt(
      ctx.exam.id,
      ctx.student.id,
      'Student',
    );
    assert.equal(memberAccess.allowed, true);
    assert.deepEqual(Object.keys(memberAccess.exam!).sort(), [
      'allowReview',
      'durationMinutes',
      'id',
      'instructorId',
      'multiAnswerScoring',
      'negativeMarkingPenalty',
      'questionsRevision',
      'scheduledAt',
      'status',
    ]);

    assert.equal(
      (
        await loadAccessibleExamForAttempt(
          ctx.exam.id,
          ctx.instructor.id,
          'Instructor',
        )
      ).allowed,
      true,
    );
    assert.equal(
      (
        await loadAccessibleExamForAttempt(
          ctx.exam.id,
          ctx.student.id,
          'Instructor',
        )
      ).allowed,
      false,
    );
    assert.equal(
      (
        await loadAccessibleExamForAttempt(
          ctx.exam.id,
          'any-admin-id',
          'SuperAdmin',
        )
      ).allowed,
      true,
    );

    await prisma.exam.update({
      where: { id: ctx.exam.id },
      data: { groups: { set: [{ id: ctx.groupB.id }] } },
    });
    assert.equal(
      (
        await loadAccessibleExamForAttempt(
          ctx.exam.id,
          ctx.student.id,
          'Student',
        )
      ).allowed,
      false,
    );

    await prisma.examAttempt.create({
      data: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        answers: {},
        correctCount: 0,
        totalQuestions: 0,
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    // The compatibility trigger mirrors the legacy write into the new ledger.
    assert.equal(
      await prisma.examAttemptRun.count({
        where: { examId: ctx.exam.id, studentId: ctx.student.id },
      }),
      1,
    );
    const lockedAttemptCount = await withExamWriteLock(
      ctx.exam.id,
      async (_tx, { attemptCount }) => attemptCount,
    );
    assert.equal(lockedAttemptCount, 1);

    assert.equal(
      (
        await loadAccessibleExamForAttempt(
          ctx.exam.id,
          ctx.student.id,
          'Student',
        )
      ).allowed,
      true,
    );
    const fullAccess = await loadAccessibleExam(
      ctx.exam.id,
      ctx.student.id,
      'Student',
    );
    assert.equal(fullAccess.allowed, true);

    await prisma.exam.update({
      where: { id: ctx.exam.id },
      data: { status: 'Draft' },
    });
    assert.equal(
      (
        await loadAccessibleExamForAttempt(
          ctx.exam.id,
          ctx.student.id,
          'Student',
        )
      ).allowed,
      false,
    );
  } finally {
    try {
      await prisma.examAttempt.deleteMany({ where: { examId: ctx.exam.id } });
      assert.equal(
        await prisma.examAttemptRun.count({
          where: { examId: ctx.exam.id },
        }),
        0,
      );
    } finally {
      await cleanup(ctx);
    }
  }
});

test('isStudentInExamGroups: عضو گروه آزمون true، بعد از تغییر گروه false', async (t) => {
  if (!dbAvailable) return unavailable(t, 'دیتابیس در دسترس نیست');
  const ctx = await setup();
  try {
    assert.equal(
      await prisma.$transaction((tx) =>
        isStudentInExamGroups(tx, ctx.exam.id, ctx.student.id),
      ),
      true,
    );

    await prisma.exam.update({
      where: { id: ctx.exam.id },
      data: { groups: { set: [{ id: ctx.groupB.id }] } },
    });

    assert.equal(
      await prisma.$transaction((tx) =>
        isStudentInExamGroups(tx, ctx.exam.id, ctx.student.id),
      ),
      false,
    );
  } finally {
    await cleanup(ctx);
  }
});

test('start هم‌زمان با تغییر گروه‌ها: بعد از FOR SHARE مجوز کهنه دیده نمی‌شه', async (t) => {
  if (!dbAvailable) return unavailable(t, 'دیتابیس در دسترس نیست');
  const ctx = await setup();
  try {
    const writerHasLock = deferred();
    const releaseWriter = deferred();

    // مدرس: گروه‌ها رو عوض می‌کنه و commit رو نگه می‌داره
    const writer = withExamWriteLock(ctx.exam.id, async (tx) => {
      await tx.exam.update({
        where: { id: ctx.exam.id },
        data: { groups: { set: [{ id: ctx.groupB.id }] } },
      });
      writerHasLock.resolve();
      await releaseWriter.promise;
    });
    await writerHasLock.promise;

    // دانشجو: مثل /start، اول قفل مشترک بعد چک عضویت (پشت writer منتظر می‌مونه)
    const reader = prisma.$transaction(async (tx) => {
      await lockExamForShare(tx, ctx.exam.id);
      return isStudentInExamGroups(tx, ctx.exam.id, ctx.student.id);
    });

    await sleep(300);
    releaseWriter.resolve();
    await writer;

    assert.equal(await reader, false);
  } finally {
    await cleanup(ctx);
  }
});

test('finalizer is idempotent under concurrent finishes', async (t) => {
  if (!dbAvailable) return unavailable(t, 'دیتابیس در دسترس نیست');
  const ctx = await setup();
  try {
    const question = await prisma.examQuestion.create({
      data: {
        examId: ctx.exam.id,
        order: 1,
        textSnapshot: '2 + 2?',
        optionsSnapshot: ['3', '4'],
        correctIndexSnapshot: 1,
        correctOptionIndexesSnapshot: [1],
      },
    });
    const startedAt = new Date();
    const legacyAttempt = await prisma.examAttempt.create({
      data: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        answers: {},
        correctCount: 0,
        totalQuestions: 0,
        startedAt,
        expiresAt: new Date(startedAt.getTime() + 30 * 60_000),
      },
    });
    const finishedAt = new Date();
    const common = {
      attemptRunId: legacyAttempt.id,
      examId: ctx.exam.id,
      questionsRevision: 0,
      multiAnswerScoring: 'ALL_OR_NOTHING' as const,
      negativeMarkingPenalty: 0,
      endedByTimeout: false,
    };

    const results = await Promise.all([
      finalizeAttempt({
        ...common,
        answers: { [question.id]: 1 },
        finishedAt,
      }),
      finalizeAttempt({
        ...common,
        answers: { [question.id]: 0 },
        finishedAt: new Date(finishedAt.getTime() + 1),
      }),
    ]);

    assert.equal(results.filter((result) => result.won).length, 1);
    const winner = results.find((result) => result.won)!;
    const run = await prisma.examAttemptRun.findUniqueOrThrow({
      where: { id: legacyAttempt.id },
    });
    const legacy = await prisma.examAttempt.findUniqueOrThrow({
      where: { id: legacyAttempt.id },
    });

    assert.deepEqual(run.answers, winner.attempt.answers);
    assert.equal(run.correctCount, winner.attempt.correctCount);
    assert.equal(
      run.earnedScore.toNumber(),
      winner.attempt.earnedScore.toNumber(),
    );
    assert.equal(run.finishedAt?.getTime(), legacy.finishedAt?.getTime());
    assert.deepEqual(legacy.answers, run.answers);

    const retry = await finalizeAttempt({
      ...common,
      answers: { [question.id]: winner.attempt.correctCount === 1 ? 0 : 1 },
      finishedAt: new Date(finishedAt.getTime() + 2),
    });
    assert.equal(retry.won, false);
    assert.deepEqual(retry.attempt.answers, run.answers);
  } finally {
    try {
      await prisma.examAttempt.deleteMany({ where: { examId: ctx.exam.id } });
    } finally {
      await cleanup(ctx);
    }
  }
});

test('expired sweeper grades latest run answers', async (t) => {
  if (!dbAvailable) return unavailable(t, 'دیتابیس در دسترس نیست');
  const ctx = await setup();
  try {
    const question = await prisma.examQuestion.create({
      data: {
        examId: ctx.exam.id,
        order: 1,
        textSnapshot: '2 + 2?',
        optionsSnapshot: ['3', '4'],
        correctIndexSnapshot: 1,
        correctOptionIndexesSnapshot: [1],
      },
    });
    const expiresAt = new Date(Date.now() - FINISH_GRACE_MS - 60_000);
    const legacyAttempt = await prisma.examAttempt.create({
      data: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        answers: { [question.id]: 0 },
        correctCount: 0,
        totalQuestions: 0,
        startedAt: new Date(expiresAt.getTime() - 30 * 60_000),
        expiresAt,
      },
    });

    // Model a ledger-native answer write while the legacy row is still stale.
    await prisma.examAttemptRun.update({
      where: { id: legacyAttempt.id },
      data: { answers: { [question.id]: 1 }, answersRevision: 2 },
    });

    assert.equal(await finalizeExpiredAttempts({ examId: ctx.exam.id }), 1);

    const run = await prisma.examAttemptRun.findUniqueOrThrow({
      where: { id: legacyAttempt.id },
    });
    const legacy = await prisma.examAttempt.findUniqueOrThrow({
      where: { id: legacyAttempt.id },
    });
    assert.deepEqual(run.answers, { [question.id]: 1 });
    assert.equal(run.correctCount, 1);
    assert.equal(run.earnedScore.toNumber(), 1);
    assert.equal(run.finishedAt?.getTime(), expiresAt.getTime());
    assert.deepEqual(legacy.answers, run.answers);
    assert.equal(legacy.correctCount, run.correctCount);
  } finally {
    try {
      await prisma.examAttempt.deleteMany({ where: { examId: ctx.exam.id } });
    } finally {
      await cleanup(ctx);
    }
  }
});

test('lifecycle routes use the attempt run ledger', () => {
  const lifecycle = readFileSync(
    resolve(__dirname, '../src/routes/examAttempts/attemptLifecycle.routes.ts'),
    'utf8',
  );
  const queries = readFileSync(
    resolve(__dirname, '../src/routes/examAttempts/attemptQueries.routes.ts'),
    'utf8',
  );
  const history = readFileSync(
    resolve(__dirname, '../src/routes/myAttempts.ts'),
    'utf8',
  );
  const questionReads = readFileSync(
    resolve(__dirname, '../src/routes/questions/examQuestionsRead.routes.ts'),
    'utf8',
  );

  assert.match(lifecycle, /tx\.examAttemptRun\.aggregate\(/);
  assert.match(lifecycle, /attemptCount >= settings\.maxAttempts/);
  assert.match(lifecycle, /tx\.examAttemptRun\.create\(/);
  assert.match(lifecycle, /examAttemptRunEvent\.create\(/);
  assert.match(lifecycle, /UPDATE "exam_attempt_runs"/);
  assert.match(queries, /prisma\.examAttemptRun\.findFirst\(/);
  assert.match(queries, /orderBy: \{ attemptNumber: 'desc' \}/);
  assert.match(history, /prisma\.examAttemptRun\.findMany\(/);
  assert.match(history, /attemptNumber: a\.attemptNumber/);
  assert.match(history, /attemptNumber: 'desc'/);
  assert.match(queries, /parseAttemptNumber\(req\.query\.attemptNumber\)/);
  assert.match(queries, /attemptNumber: requestedAttemptNumber/);
  assert.match(questionReads, /prisma\.examAttemptRun\.findFirst\(/);
  assert.match(questionReads, /attemptNumber: requestedAttemptNumber/);
  assert.doesNotMatch(questionReads, /prisma\.examAttempt\.findUnique\(/);
});

test('numbered runs preserve the legacy row', async (t) => {
  if (!dbAvailable) return unavailable(t, 'PostgreSQL در دسترس نیست');
  const ctx = await setup();
  try {
    await prisma.exam.update({
      where: { id: ctx.exam.id },
      data: { maxAttempts: 2 },
    });

    const startedAt = new Date();
    const legacyAttempt = await prisma.examAttempt.create({
      data: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        answers: {},
        correctCount: 0,
        totalQuestions: 0,
        startedAt,
        expiresAt: new Date(startedAt.getTime() + 30 * 60_000),
      },
    });
    const secondRun = await prisma.examAttemptRun.create({
      data: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        attemptNumber: 2,
        answers: {},
        correctCount: 0,
        totalQuestions: 0,
        startedAt: new Date(startedAt.getTime() + 60_000),
        expiresAt: new Date(startedAt.getTime() + 31 * 60_000),
      },
    });
    const event = await prisma.examAttemptRunEvent.create({
      data: {
        attemptRunId: secondRun.id,
        type: 'TAB_HIDDEN',
      },
    });

    const runs = await prisma.examAttemptRun.findMany({
      where: { examId: ctx.exam.id, studentId: ctx.student.id },
      orderBy: { attemptNumber: 'asc' },
    });
    assert.deepEqual(
      runs.map((run) => run.attemptNumber),
      [1, 2],
    );
    assert.equal(runs[0].id, legacyAttempt.id);
    assert.equal(runs[1].id, secondRun.id);
    assert.equal(
      await prisma.examAttempt.count({
        where: { examId: ctx.exam.id, studentId: ctx.student.id },
      }),
      1,
    );
    assert.equal(
      await prisma.examAttemptRunEvent.count({
        where: { attemptRunId: secondRun.id, id: event.id },
      }),
      1,
    );
    assert.equal(
      await prisma.examAttemptRun.count({
        where: {
          examId: ctx.exam.id,
          studentId: ctx.student.id,
          attemptNumber: { gt: 2 },
        },
      }),
      0,
    );
  } finally {
    try {
      await prisma.examAttemptRun.deleteMany({
        where: { examId: ctx.exam.id, attemptNumber: { gt: 1 } },
      });
      await prisma.examAttempt.deleteMany({ where: { examId: ctx.exam.id } });
    } finally {
      await cleanup(ctx);
    }
  }
});

test('student result history includes every completed numbered run', async (t) => {
  if (!dbAvailable) return unavailable(t, 'PostgreSQL در دسترس نیست');
  const ctx = await setup();
  try {
    const firstFinishedAt = new Date(Date.now() - 120_000);
    const secondFinishedAt = new Date(Date.now() - 60_000);
    const legacyAttempt = await prisma.examAttempt.create({
      data: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        answers: {},
        correctCount: 8,
        totalQuestions: 10,
        earnedScore: 8,
        startedAt: new Date(firstFinishedAt.getTime() - 30 * 60_000),
        expiresAt: firstFinishedAt,
        finishedAt: firstFinishedAt,
        shuffleSeed: 'first-run-seed',
      },
    });
    const secondRun = await prisma.examAttemptRun.create({
      data: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        attemptNumber: 2,
        answers: {},
        correctCount: 9,
        totalQuestions: 10,
        earnedScore: 9,
        startedAt: new Date(secondFinishedAt.getTime() - 30 * 60_000),
        expiresAt: secondFinishedAt,
        finishedAt: secondFinishedAt,
        shuffleSeed: 'second-run-seed',
      },
    });

    const selectedFirstRun = await prisma.examAttemptRun.findFirst({
      where: {
        examId: ctx.exam.id,
        studentId: ctx.student.id,
        attemptNumber: 1,
      },
      select: { id: true, attemptNumber: true, shuffleSeed: true },
      orderBy: { attemptNumber: 'desc' },
    });
    const latestRun = await prisma.examAttemptRun.findFirst({
      where: { examId: ctx.exam.id, studentId: ctx.student.id },
      select: { id: true, attemptNumber: true, shuffleSeed: true },
      orderBy: { attemptNumber: 'desc' },
    });

    assert.equal(selectedFirstRun?.id, legacyAttempt.id);
    assert.equal(selectedFirstRun?.shuffleSeed, 'first-run-seed');
    assert.equal(latestRun?.id, secondRun.id);
    assert.equal(latestRun?.shuffleSeed, 'second-run-seed');

    const history = await prisma.examAttemptRun.findMany({
      where: { studentId: ctx.student.id, finishedAt: { not: null } },
      include: {
        exam: { select: { id: true, title: true, allowReview: true } },
      },
      orderBy: [{ finishedAt: 'desc' }, { attemptNumber: 'desc' }],
    });

    assert.deepEqual(
      history.map((attempt) => attempt.attemptNumber),
      [2, 1],
    );
    assert.deepEqual(
      history.map((attempt) => attempt.id),
      [secondRun.id, legacyAttempt.id],
    );
    assert.equal(history[0].exam.id, ctx.exam.id);
    assert.equal(history[1].exam.id, ctx.exam.id);
    assert.equal(history[0].earnedScore.toNumber(), 9);
    assert.equal(history[1].earnedScore.toNumber(), 8);
  } finally {
    try {
      await prisma.examAttemptRun.deleteMany({
        where: { examId: ctx.exam.id, attemptNumber: { gt: 1 } },
      });
      await prisma.examAttempt.deleteMany({ where: { examId: ctx.exam.id } });
    } finally {
      await cleanup(ctx);
    }
  }
});
