import { Router } from 'express';

import { requireAuth, requireRole } from '../../middleware/requireAuth';
import { asyncHandler } from '../../lib/asyncHandler';
import { badRequest, requiredRouteParam } from '../../lib/errors';
import { prepareQuotaGuard } from '../../lib/quota';

import {
  createQuestionSchema,
  updateQuestionSchema,
  bulkQuestionsSchema,
} from '../../validation/questionSchemas';

import {
  assertExamQuestionsEditable,
  createExamQuestion,
  createExamQuestionsBulk,
  deleteExamQuestion,
  loadExamOrThrow,
  serializeExamQuestion,
  updateExamQuestion,
} from './examQuestions.service';
const router = Router({
  mergeParams: true,
});

router.use(requireAuth);
router.use(requireRole('Instructor'));

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { sub, role } = req.user!;

    const exam = await loadExamOrThrow(
      requiredRouteParam(req.params.examId),
      sub,
      role,
    );
    assertExamQuestionsEditable(exam);

    const parsed = createQuestionSchema.safeParse(req.body);

    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    // Quota checks and creation must share the instructor-locked transaction.
    const quotaGuard =
      role === 'Instructor'
        ? await prepareQuotaGuard(sub, 'questions')
        : undefined;

    const question = await createExamQuestion(exam.id, parsed.data, quotaGuard);

    return res.status(201).json(serializeExamQuestion(question));
  }),
);

router.post(
  '/bulk',
  asyncHandler(async (req, res) => {
    const { sub, role } = req.user!;

    const exam = await loadExamOrThrow(
      requiredRouteParam(req.params.examId),
      sub,
      role,
    );
    assertExamQuestionsEditable(exam);

    const parsed = bulkQuestionsSchema.safeParse(req.body);

    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    const quotaGuard =
      role === 'Instructor'
        ? await prepareQuotaGuard(sub, 'questions', parsed.data.length)
        : undefined;

    const questions = await createExamQuestionsBulk(
      exam.id,
      parsed.data,
      quotaGuard,
    );

    return res.status(201).json(questions.map(serializeExamQuestion));
  }),
);

router.put(
  '/:questionId',
  asyncHandler(async (req, res) => {
    const { sub, role } = req.user!;

    const exam = await loadExamOrThrow(
      requiredRouteParam(req.params.examId),
      sub,
      role,
    );
    assertExamQuestionsEditable(exam);

    const parsed = updateQuestionSchema.safeParse(req.body);

    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    const question = await updateExamQuestion(
      exam.id,
      requiredRouteParam(req.params.questionId),
      parsed.data,
    );

    return res.json(serializeExamQuestion(question));
  }),
);

router.delete(
  '/:questionId',
  asyncHandler(async (req, res) => {
    const { sub, role } = req.user!;

    const exam = await loadExamOrThrow(
      requiredRouteParam(req.params.examId),
      sub,
      role,
    );
    assertExamQuestionsEditable(exam);

    await deleteExamQuestion(
      exam.id,
      requiredRouteParam(req.params.questionId),
    );

    return res.status(204).end();
  }),
);

export default router;
