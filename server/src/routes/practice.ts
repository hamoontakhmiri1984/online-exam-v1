import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/requireAuth';
import { asyncHandler } from '../lib/asyncHandler';
import { badRequest, requiredRouteParam, requiredRouteParam } from '../lib/errors';
import {
  accessiblePractice,
  serializePractice,
} from './practice/practice.access';
import {
  answerSchema,
  createPracticeSchema,
  randomPracticeQuestionsSchema,
  statusSchema,
  updatePracticeSchema,
} from './practice/practice.validation';
import {
  createPractice,
  deletePractice,
  setPracticeStatus,
  updatePractice,
} from './practice/practice.manage';
import {
  listPractices,
  listPracticeQuestions,
  practiceHistory,
} from './practice/practice.read';
import { answerPractice } from './practice/practice.answers';
import { randomPracticeQuestions } from './practice/practice.random';
import type { z } from 'zod';
const router = Router();
router.use(requireAuth);
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.output<T> {
  const value = schema.safeParse(body);
  if (!value.success) throw badRequest(value.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است');
  return value.data;
}
router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await listPractices(req.user!, req.query));
  }),
);
router.post(
  '/',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(
        await createPractice(
          req.user!.sub,
          parse(createPracticeSchema, req.body),
        ),
      );
  }),
);
router.post(
  '/random-questions',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    res.json(
      await randomPracticeQuestions(
        req.user!.sub,
        parse(randomPracticeQuestionsSchema, req.body),
      ),
    );
  }),
);
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(
      serializePractice(
        await accessiblePractice(prisma, requiredRouteParam(requiredRouteParam(req.params.id)), req.user!),
        req.user!,
      ),
    );
  }),
);
router.put(
  '/:id',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    res.json(
      await updatePractice(
        requiredRouteParam(requiredRouteParam(req.params.id)),
        req.user!.sub,
        parse(updatePracticeSchema, req.body),
      ),
    );
  }),
);
router.delete(
  '/:id',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    await deletePractice(requiredRouteParam(requiredRouteParam(req.params.id)), req.user!.sub);
    res.status(204).end();
  }),
);
router.post(
  '/:id/status',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    res.json(
      await setPracticeStatus(
        requiredRouteParam(requiredRouteParam(req.params.id)),
        req.user!.sub,
        parse(statusSchema, req.body).status,
      ),
    );
  }),
);
router.get(
  '/:id/questions',
  asyncHandler(async (req, res) => {
    res.json(await listPracticeQuestions(requiredRouteParam(requiredRouteParam(req.params.id)), req.user!, req.query));
  }),
);
router.get(
  '/:id/questions/:questionId/history',
  requireRole('Student'),
  asyncHandler(async (req, res) => {
    res.json(
      await practiceHistory(
        requiredRouteParam(requiredRouteParam(req.params.id)),
        requiredRouteParam(requiredRouteParam(req.params.questionId)),
        req.user!.sub,
        req.query,
      ),
    );
  }),
);
router.post(
  '/:id/questions/:questionId/answers',
  requireRole('Student'),
  asyncHandler(async (req, res) => {
    res.json(
      await answerPractice(
        requiredRouteParam(requiredRouteParam(req.params.id)),
        requiredRouteParam(requiredRouteParam(req.params.questionId)),
        req.user!.sub,
        parse(answerSchema, req.body),
      ),
    );
  }),
);
export default router;
