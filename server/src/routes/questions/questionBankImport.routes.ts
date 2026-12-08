import { Router } from 'express';

import { requireAuth, requireRole } from '../../middleware/requireAuth';

import { asyncHandler } from '../../lib/asyncHandler';
import { badRequest, forbidden, notFound } from '../../lib/errors';

import { loadAccessibleExam } from '../../lib/examAccess';

import { addBankQuestionsToExamSchema } from '../../validation/questionSchemas';

import {
  assertExamQuestionsEditable,
  serializeExamQuestion,
} from './examQuestions.service';
import { importBankQuestionsToExam } from './questionBankImport.service';

const router = Router({
  mergeParams: true,
});

router.use(requireAuth);

router.post(
  '/from-bank',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    const { sub, role } = req.user!;

    const { exam, allowed } = await loadAccessibleExam(
      req.params.examId,
      sub,
      role,
    );

    if (!exam) {
      throw notFound('آزمون یافت نشد');
    }

    if (!allowed) {
      throw forbidden();
    }

    assertExamQuestionsEditable(exam);

    const parsed = addBankQuestionsToExamSchema.safeParse(req.body);

    if (!parsed.success) {
      throw badRequest(parsed.error.issues[0].message);
    }

    // Bank imports retain source identity and do not consume the question quota twice.

    const questions = await importBankQuestionsToExam(
      exam.id,
      parsed.data.questionIds,
      role === 'Instructor' ? sub : undefined,
    );

    return res.status(201).json(questions.map(serializeExamQuestion));
  }),
);

export default router;
