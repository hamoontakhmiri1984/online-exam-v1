import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { logEvent } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import {
  loadAccessibleExamForAttempt,
  isStudentInExamGroups,
} from '../../lib/examAccess';
import { lockExamForShare } from '../../lib/examLock';
import { requireExamClientLease } from '../../lib/examClientLease';
import { getExamWindowEndMs } from '../../lib/examTiming';
import {
  FINISH_GRACE_MS,
  finalizeAttempt,
  finalizeExpiredAttempts,
  notifyInstructorsAboutFinish,
} from '../../lib/attemptFinalize';
import { requireAuth, requireRole } from '../../middleware/requireAuth';
import {
  examAttemptAnswersLimiter,
  examAttemptEventLimiter,
  examAttemptFinishLimiter,
  examAttemptStartLimiter,
} from '../../middleware/rateLimiters';
import {
  attemptEventSchema,
  finishAttemptSchema,
  autosaveAnswersSchema,
} from '../../validation/attemptSchemas';
import { asyncHandler } from '../../lib/asyncHandler';
import {
  notFound,
  forbidden,
  badRequest,
  conflict,
  requiredRouteParam,
} from '../../lib/errors';

import { serializeStudentAttempt } from './examAttempts.service';
const router = Router({ mergeParams: true });
router.use(requireAuth);

router.post(
  '/events',
  requireRole('Student'),
  examAttemptEventLimiter,
  asyncHandler(async (req, res) => {
    const { sub } = req.user!;
    const { exam, allowed } = await loadAccessibleExamForAttempt(
      requiredRouteParam(req.params.examId),
      sub,
      'Student',
    );
    if (!exam) throw notFound('آزمون یافت نشد');
    if (!allowed) throw forbidden();

    const parsed = attemptEventSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    const attempt = await prisma.examAttemptRun.findFirst({
      where: { examId: exam.id, studentId: sub },
      orderBy: { attemptNumber: 'desc' },
      select: {
        id: true,
        examId: true,
        studentId: true,
        finishedAt: true,
        expiresAt: true,
      },
    });
    if (!attempt) throw notFound('هنوز این آزمون رو شروع نکردی');
    if (attempt.finishedAt) throw conflict('این آزمون قبلاً ثبت شده');
    if (Date.now() > attempt.expiresAt.getTime() + FINISH_GRACE_MS) {
      throw conflict('زمان این آزمون تموم شده');
    }

    await requireExamClientLease(req, attempt);
    await prisma.examAttemptRunEvent.create({
      data: { attemptRunId: attempt.id, type: parsed.data.type },
    });
    res.status(201).json({ recorded: true });
  }),
);

router.post(
  '/start',
  requireRole('Student'),
  examAttemptStartLimiter,
  asyncHandler(async (req, res) => {
    const { sub } = req.user!;
    const { exam, allowed } = await loadAccessibleExamForAttempt(
      requiredRouteParam(req.params.examId),
      sub,
      'Student',
    );
    if (!exam) throw notFound('آزمون یافت نشد');
    if (!allowed) throw forbidden();

    if (Date.now() < exam.scheduledAt.getTime()) {
      throw forbidden('این آزمون هنوز شروع نشده');
    }

    // Finalize expired runs before deciding whether another numbered run may start.
    await finalizeExpiredAttempts({ examId: exam.id, studentId: sub });

    const result = await prisma.$transaction(async (tx) => {
      // Keep exam edits excluded while checking the question set and starting a run.
      const locked = await lockExamForShare(tx, exam.id);

      if (locked.status !== 'Published') throw forbidden();

      // Serialize starts for this student/exam. The exam share lock still permits
      // starts by other students while this row lock prevents duplicate run numbers.
      await tx.$queryRaw`
        SELECT "id" FROM "users" WHERE "id" = ${sub} FOR UPDATE
      `;

      const activeAttempt = await tx.examAttemptRun.findFirst({
        where: {
          examId: exam.id,
          studentId: sub,
          finishedAt: null,
        },
        orderBy: { attemptNumber: 'desc' },
      });
      if (activeAttempt) {
        if (Date.now() > activeAttempt.expiresAt.getTime() + FINISH_GRACE_MS) {
          throw conflict(
            'زمان آزمون تمام شده؛ نتیجه‌ی تلاش قبلی در حال ثبت است',
          );
        }
        return { attempt: activeAttempt, created: false };
      }

      if (Date.now() < locked.scheduledAt.getTime()) {
        throw forbidden('این آزمون هنوز شروع نشده');
      }

      const settings = await tx.exam.findUniqueOrThrow({
        where: { id: exam.id },
        select: { maxAttempts: true },
      });
      const history = await tx.examAttemptRun.aggregate({
        where: { examId: exam.id, studentId: sub },
        _count: { _all: true },
        _max: { attemptNumber: true },
      });
      const attemptCount = history._count._all;
      if (attemptCount >= settings.maxAttempts) {
        throw conflict(
          `حداکثر تعداد مجاز شرکت در این آزمون (${settings.maxAttempts} بار) استفاده شده است`,
        );
      }

      // A previous run preserves access if group membership was later removed.
      if (attemptCount === 0) {
        const stillMember = await isStudentInExamGroups(tx, exam.id, sub);
        if (!stillMember) throw forbidden();
      }

      const questionCount = await tx.examQuestion.count({
        where: { examId: exam.id },
      });
      if (questionCount === 0) {
        throw forbidden('این آزمون هنوز سوالی نداره');
      }

      const windowEnd = getExamWindowEndMs(locked);
      if (Date.now() >= windowEnd) {
        throw forbidden('زمان این آزمون تموم شده');
      }

      const now = new Date();
      // Every run gets a fresh duration, bounded by the shared exam window.
      const fullDurationEnd = now.getTime() + locked.durationMinutes * 60_000;
      const expiresAt = new Date(Math.min(fullDurationEnd, windowEnd));
      const attemptNumber = (history._max.attemptNumber ?? 0) + 1;
      const shuffleSeed = randomUUID();
      const runData = {
        examId: exam.id,
        studentId: sub,
        attemptNumber,
        shuffleSeed,
        answers: {},
        correctCount: 0,
        totalQuestions: 0,
        startedAt: now,
        expiresAt,
        finishedAt: null,
      };

      if (attemptNumber === 1) {
        // Preserve the first legacy row; its database trigger creates run #1.
        const legacyAttempt = await tx.examAttempt.create({
          data: {
            examId: exam.id,
            studentId: sub,
            shuffleSeed,
            answers: {},
            correctCount: 0,
            totalQuestions: 0,
            startedAt: now,
            expiresAt,
            finishedAt: null,
          },
        });
        const attempt = await tx.examAttemptRun.findUniqueOrThrow({
          where: { id: legacyAttempt.id },
        });
        return { attempt, created: true };
      }

      const attempt = await tx.examAttemptRun.create({ data: runData });
      return { attempt, created: true };
    });

    await requireExamClientLease(req, result.attempt);
    res.status(result.created ? 201 : 200).json({
      startedAt: result.attempt.startedAt.toISOString(),
      expiresAt: result.attempt.expiresAt.toISOString(),
      serverNow: new Date().toISOString(),
    });
  }),
);

router.post(
  '/finish',
  requireRole('Student'),
  examAttemptFinishLimiter,
  asyncHandler(async (req, res) => {
    const { sub } = req.user!;
    const { exam, allowed } = await loadAccessibleExamForAttempt(
      requiredRouteParam(req.params.examId),
      sub,
      'Student',
    );
    if (!exam) throw notFound('آزمون یافت نشد');
    if (!allowed) throw forbidden();

    const parsed = finishAttemptSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    const existing = await prisma.examAttemptRun.findFirst({
      where: { examId: exam.id, studentId: sub },
      orderBy: { attemptNumber: 'desc' },
    });
    if (!existing) throw notFound('هنوز این آزمون رو شروع نکردی');
    if (existing.finishedAt) {
      // Retries follow the same answer-review policy as the first submission.
      return res.json(
        await serializeStudentAttempt(existing, exam.allowReview),
      );
    }

    await requireExamClientLease(req, existing);
    const now = new Date();
    const endedByTimeout = now.getTime() >= existing.expiresAt.getTime();
    const finishedAt = endedByTimeout ? existing.expiresAt : now;

    // After the grace period, ignore incoming answers and grade the saved ones.
    const tooLate =
      now.getTime() > existing.expiresAt.getTime() + FINISH_GRACE_MS;
    // Only the winning finalizer may send the completion notification.
    const { won, attempt } = await finalizeAttempt({
      attemptRunId: existing.id,
      examId: exam.id,
      questionsRevision: exam.questionsRevision,
      // After the grace period, load the newest saved run answers under lock.
      answers: tooLate ? undefined : parsed.data.answers,
      multiAnswerScoring: exam.multiAnswerScoring,
      negativeMarkingPenalty: exam.negativeMarkingPenalty.toNumber(),
      finishedAt,
      endedByTimeout,
    });

    if (won) {
      await notifyInstructorsAboutFinish(attempt).catch((err) =>
        logEvent('error', 'notifyInstructorsAboutFinish failed:', err),
      );
    }

    res.json(await serializeStudentAttempt(attempt, exam.allowReview));
  }),
);

router.patch(
  '/answers',
  requireRole('Student'),
  examAttemptAnswersLimiter,
  asyncHandler(async (req, res) => {
    const { sub } = req.user!;
    const { exam, allowed } = await loadAccessibleExamForAttempt(
      requiredRouteParam(req.params.examId),
      sub,
      'Student',
    );
    if (!exam) throw notFound('آزمون یافت نشد');
    if (!allowed) throw forbidden();

    const parsed = autosaveAnswersSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    const existing = await prisma.examAttemptRun.findFirst({
      where: { examId: exam.id, studentId: sub },
      orderBy: { attemptNumber: 'desc' },
    });
    if (!existing) throw notFound('هنوز این آزمون رو شروع نکردی');
    if (existing.finishedAt) throw conflict('این آزمون قبلاً ثبت شده');
    if (Date.now() > existing.expiresAt.getTime() + FINISH_GRACE_MS) {
      throw conflict('زمان این آزمون تموم شده');
    }

    await requireExamClientLease(req, existing);
    // Persist only newer revisions on unfinished attempts within the deadline.
    const { answers, revision } = parsed.data;
    const count = await prisma.$executeRaw`
      UPDATE "exam_attempt_runs"
      SET "answers" = ${JSON.stringify(answers)}::jsonb,
          "answersRevision" = ${revision}
      WHERE "id" = ${existing.id}
        AND "finishedAt" IS NULL
        AND "answersRevision" < ${revision}
        AND "expiresAt" + (${FINISH_GRACE_MS}::double precision * interval '1 millisecond')
            >= (clock_timestamp() AT TIME ZONE 'UTC')
    `;

    if (count === 0) {
      const current = await prisma.examAttemptRun.findUnique({
        where: { id: existing.id },
        select: { finishedAt: true, expiresAt: true, answersRevision: true },
      });
      if (!current || current.finishedAt) {
        throw conflict('این آزمون قبلاً ثبت شده');
      }
      if (Date.now() > current.expiresAt.getTime() + FINISH_GRACE_MS) {
        throw conflict('زمان این آزمون تموم شده');
      }
      // Return the stored revision so clients can recover from stale writes.
      return res.json({ saved: false, revision: current.answersRevision });
    }

    res.json({ saved: true, revision });
  }),
);

export default router;
