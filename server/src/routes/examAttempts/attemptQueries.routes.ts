import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { loadAccessibleExamForAttempt } from '../../lib/examAccess';
import { finalizeExpiredAttempts } from '../../lib/attemptFinalize';
import { requireAuth, requireRole } from '../../middleware/requireAuth';
import { asyncHandler } from '../../lib/asyncHandler';
import { notFound, forbidden, badRequest, requiredRouteParam, requiredRouteParam } from '../../lib/errors';
import { pagedResult, parsePaging } from '../../lib/adminPaging';

import {
  serializeAttempt,
  serializeAttemptWithResultSummary,
} from './examAttempts.service';
import { requireExamClientLease } from '../../lib/examClientLease';

function parseAttemptNumber(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(Number(value))
  ) {
    throw badRequest('شماره تلاش معتبر نیست');
  }
  return Number(value);
}

const router = Router({ mergeParams: true });
router.use(requireAuth);

router.get(
  '/audit',
  requireRole('Instructor', 'SuperAdmin'),
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { exam, allowed } = await loadAccessibleExamForAttempt(
      requiredRouteParam(requiredRouteParam(req.params.examId)),
      sub,
      role,
    );
    if (!exam) throw notFound('آزمون یافت نشد');
    if (!allowed) throw forbidden();

    const paging = parsePaging(req.query);
    await finalizeExpiredAttempts({ examId: exam.id });
    const where = { examId: exam.id };
    const [attempts, total] = await prisma.$transaction([
      prisma.examAttemptRun.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        include: {
          student: { select: { id: true, name: true, username: true } },
          events: {
            where: {
              type: {
                in: [
                  'TAB_HIDDEN',
                  'FULLSCREEN_EXIT',
                  'WINDOW_BLUR',
                  'COPY_ATTEMPT',
                  'PASTE_ATTEMPT',
                ],
              },
            },
            select: { type: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      prisma.examAttemptRun.count({ where }),
    ]);

    const items = attempts.map((attempt) => ({
      ...serializeAttempt(attempt),
      student: attempt.student,
      tabSwitchCount: attempt.events.filter(
        (event) => event.type === 'TAB_HIDDEN',
      ).length,
      tabSwitches: attempt.events
        .filter((event) => event.type === 'TAB_HIDDEN')
        .map((event) => event.createdAt.toISOString()),
      fullscreenExitCount: attempt.events.filter(
        (event) => event.type === 'FULLSCREEN_EXIT',
      ).length,
      fullscreenExits: attempt.events
        .filter((event) => event.type === 'FULLSCREEN_EXIT')
        .map((event) => event.createdAt.toISOString()),
      windowBlurCount: attempt.events.filter(
        (event) => event.type === 'WINDOW_BLUR',
      ).length,
      windowBlurs: attempt.events
        .filter((event) => event.type === 'WINDOW_BLUR')
        .map((event) => event.createdAt.toISOString()),
      copyAttemptCount: attempt.events.filter(
        (event) => event.type === 'COPY_ATTEMPT',
      ).length,
      copyAttempts: attempt.events
        .filter((event) => event.type === 'COPY_ATTEMPT')
        .map((event) => event.createdAt.toISOString()),
      pasteAttemptCount: attempt.events.filter(
        (event) => event.type === 'PASTE_ATTEMPT',
      ).length,
      pasteAttempts: attempt.events
        .filter((event) => event.type === 'PASTE_ATTEMPT')
        .map((event) => event.createdAt.toISOString()),
    }));

    res.json(pagedResult(items, total, paging));
  }),
);

router.get(
  '/',
  requireRole('Instructor', 'SuperAdmin'),
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { exam, allowed } = await loadAccessibleExamForAttempt(
      requiredRouteParam(requiredRouteParam(req.params.examId)),
      sub,
      role,
    );
    if (!exam) throw notFound('آزمون یافت نشد');
    if (!allowed) throw forbidden();

    await finalizeExpiredAttempts({ examId: exam.id });

    const attempts = await prisma.examAttemptRun.findMany({
      where: { examId: exam.id, finishedAt: { not: null } },
      include: {
        events: {
          where: {
            type: {
              in: [
                'TAB_HIDDEN',
                'FULLSCREEN_EXIT',
                'WINDOW_BLUR',
                'COPY_ATTEMPT',
                'PASTE_ATTEMPT',
              ],
            },
          },
          select: { type: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    res.json(
      attempts.map((attempt) => ({
        ...serializeAttempt(attempt),
        tabSwitchCount: attempt.events.filter(
          (event) => event.type === 'TAB_HIDDEN',
        ).length,
        tabSwitches: attempt.events
          .filter((event) => event.type === 'TAB_HIDDEN')
          .map((event) => event.createdAt.toISOString()),
        fullscreenExitCount: attempt.events.filter(
          (event) => event.type === 'FULLSCREEN_EXIT',
        ).length,
        fullscreenExits: attempt.events
          .filter((event) => event.type === 'FULLSCREEN_EXIT')
          .map((event) => event.createdAt.toISOString()),
        windowBlurCount: attempt.events.filter(
          (event) => event.type === 'WINDOW_BLUR',
        ).length,
        windowBlurs: attempt.events
          .filter((event) => event.type === 'WINDOW_BLUR')
          .map((event) => event.createdAt.toISOString()),
        copyAttemptCount: attempt.events.filter(
          (event) => event.type === 'COPY_ATTEMPT',
        ).length,
        copyAttempts: attempt.events
          .filter((event) => event.type === 'COPY_ATTEMPT')
          .map((event) => event.createdAt.toISOString()),
        pasteAttemptCount: attempt.events.filter(
          (event) => event.type === 'PASTE_ATTEMPT',
        ).length,
        pasteAttempts: attempt.events
          .filter((event) => event.type === 'PASTE_ATTEMPT')
          .map((event) => event.createdAt.toISOString()),
      })),
    );
  }),
);

router.get(
  '/me',
  requireRole('Student'),
  asyncHandler(async (req, res) => {
    const { sub } = req.user!;
    const requestedAttemptNumber = parseAttemptNumber(req.query.attemptNumber);
    const { exam, allowed } = await loadAccessibleExamForAttempt(
      requiredRouteParam(requiredRouteParam(req.params.examId)),
      sub,
      'Student',
    );
    if (!exam) throw notFound('آزمون یافت نشد');
    if (!allowed) throw forbidden();

    await finalizeExpiredAttempts({ examId: exam.id, studentId: sub });

    const attempt = await prisma.examAttemptRun.findFirst({
      where: {
        examId: exam.id,
        studentId: sub,
        ...(requestedAttemptNumber === undefined
          ? {}
          : { attemptNumber: requestedAttemptNumber }),
      },
      orderBy: { attemptNumber: 'desc' },
    });
    if (!attempt) throw notFound('هنوز تو این آزمون شرکت نکردی');
    if (!attempt.finishedAt) await requireExamClientLease(req, attempt, false);

    // Include the aggregate result across completed runs alongside the latest run.
    const serialized = await serializeAttemptWithResultSummary(attempt);
    if (attempt.finishedAt && !exam.allowReview) {
      return res.json({ ...serialized, answers: undefined });
    }
    res.json(serialized);
  }),
);

export default router;
