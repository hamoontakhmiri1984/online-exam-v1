import { parseListQuery } from '../../lib/listPagination';
import { Router } from 'express';
import multer from 'multer';
import { prisma } from '../../lib/prisma';
import { requireAuth, requireRole } from '../../middleware/requireAuth';
import {
  createQuestionSchema,
  updateQuestionSchema,
  bulkQuestionsSchema,
} from '../../validation/questionSchemas';
import { asyncHandler } from '../../lib/asyncHandler';
import {
  notFound,
  forbidden,
  badRequest,
  payloadTooLarge,
  uploadLimitExceeded,
  requiredRouteParam,
} from '../../lib/errors';
import { excelUpload } from '../../lib/excelUpload';
import { createUploadConcurrencyLimiter } from '../../lib/uploadConcurrency';
import { validateUploadedFile } from '../../lib/uploadValidation';
import {
  buildQuestionsExport,
  parseQuestionsExcel,
} from '../../lib/questionExcel';
import { withQuotaForRole } from '../../lib/quota';

import {
  serializeQuestion,
  loadOwnedBank,
  loadOwnedQuestion,
} from './questionBanks.service';
const router = Router();

const limitExcelImport = createUploadConcurrencyLimiter(
  2,
  'واردکردن اکسل موقتاً شلوغ است؛ دوباره تلاش کنید',
);
router.use(requireAuth, requireRole('Instructor', 'SuperAdmin'));

router.get(
  '/:bankId/questions/export',
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { bank, allowed } = await loadOwnedBank(
      requiredRouteParam(req.params.bankId),
      sub,
      role,
    );
    if (!bank) throw notFound('بانک سوال یافت نشد');
    if (!allowed) throw forbidden();

    const questions = await prisma.question.findMany({
      where: { bankId: bank.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        text: true,
        options: true,
        correctOptionIndex: true,
        correctOptionIndexes: true,
        type: true,
        difficulty: true,
      },
    });
    const buffer = buildQuestionsExport(
      questions.map((question) => ({
        ...question,
        correctOptionIndexes:
          question.correctOptionIndexes.length > 0
            ? question.correctOptionIndexes
            : [question.correctOptionIndex],
      })),
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="question-bank-export.xlsx"',
    );
    res.send(buffer);
  }),
);

router.get(
  '/:bankId/questions',
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { bank, allowed } = await loadOwnedBank(
      requiredRouteParam(req.params.bankId),
      sub,
      role,
    );
    if (!bank) throw notFound('بانک سوال یافت نشد');
    if (!allowed) throw forbidden();

    const { page, pageSize, skip, search } = parseListQuery(req.query);
    const filter = {
      ...{ bankId: bank.id },
      ...(search
        ? { text: { contains: search, mode: 'insensitive' as const } }
        : {}),
    };
    const [questions, total] = await prisma.$transaction(
      [
        prisma.question.findMany({
          where: filter,
          include: {
            _count: {
              select: {
                practiceQuestions: {
                  where: { practice: { publishedAt: { not: null } } },
                },
              },
            },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          skip,
          take: pageSize,
        }),
        prisma.question.count({ where: filter }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    res.json({
      items: questions.map(serializeQuestion),
      total,
      page,
      pageSize,
    });
  }),
);

router.post(
  '/:bankId/questions',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { bank, allowed } = await loadOwnedBank(
      requiredRouteParam(req.params.bankId),
      sub,
      role,
    );
    if (!bank) throw notFound('بانک سوال یافت نشد');
    if (!allowed) throw forbidden();

    const parsed = createQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    const question = await withQuotaForRole(role, sub, 'questions', 1, (db) =>
      db.question.create({ data: { ...parsed.data, bankId: bank.id } }),
    );

    res.status(201).json(serializeQuestion(question));
  }),
);

router.post(
  '/:bankId/questions/bulk',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { bank, allowed } = await loadOwnedBank(
      requiredRouteParam(req.params.bankId),
      sub,
      role,
    );
    if (!bank) throw notFound('بانک سوال یافت نشد');
    if (!allowed) throw forbidden();

    const parsed = bulkQuestionsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    // Create the entire import batch in the quota-check transaction.
    const created = await withQuotaForRole(
      role,
      sub,
      'questions',
      parsed.data.length,
      (db) =>
        Promise.all(
          parsed.data.map((q) =>
            db.question.create({ data: { ...q, bankId: bank.id } }),
          ),
        ),
      { timeoutMs: 60_000 },
    );

    res.status(201).json(created.map(serializeQuestion));
  }),
);

router.post(
  '/:bankId/questions/import-excel',
  requireRole('Instructor'),
  limitExcelImport,
  (req, res, next) => {
    excelUpload.single('file')(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            payloadTooLarge('حجم فایل بیشتر از حد مجاز (۱۰ مگابایت) است'),
          );
        }
        return next(uploadLimitExceeded('آپلود فایل با خطا مواجه شد'));
      }
      if (err) return next(err);
      next();
    });
  },
  validateUploadedFile('spreadsheet'),
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { bank, allowed } = await loadOwnedBank(
      requiredRouteParam(req.params.bankId),
      sub,
      role,
    );
    if (!bank) throw notFound('بانک سوال یافت نشد');
    if (!allowed) throw forbidden();

    if (!req.file) {
      throw badRequest('فایلی ارسال نشده');
    }

    const { questions, errors } = parseQuestionsExcel(req.file.buffer);

    if (questions.length === 0) {
      return res.status(400).json({
        code: 'NO_VALID_QUESTIONS',
        error: 'هیچ سوال معتبری تو فایل پیدا نشد',
        created: [],
        errors,
      });
    }

    const created = await withQuotaForRole(
      role,
      sub,
      'questions',
      questions.length,
      (db) =>
        Promise.all(
          questions.map((q) =>
            db.question.create({ data: { ...q, bankId: bank.id } }),
          ),
        ),
      { timeoutMs: 60_000 },
    );

    res.status(201).json({
      created: created.map(serializeQuestion),
      errors,
    });
  }),
);

router.put(
  '/:bankId/questions/:id',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { bank, allowed, question } = await loadOwnedQuestion(
      requiredRouteParam(req.params.bankId),
      requiredRouteParam(req.params.id),
      sub,
      role,
    );
    if (!bank) throw notFound('بانک سوال یافت نشد');
    if (!allowed) throw forbidden();
    if (!question) throw notFound('سوال یافت نشد');

    const parsed = updateQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues[0]?.message ?? 'اطلاعات واردشده نامعتبر است',
      );
    }

    const updated = await prisma.question.update({
      where: { id: question.id },
      data: parsed.data,
    });

    res.json(serializeQuestion(updated));
  }),
);

router.delete(
  '/:bankId/questions/:id',
  requireRole('Instructor'),
  asyncHandler(async (req, res) => {
    const { role, sub } = req.user!;
    const { bank, allowed, question } = await loadOwnedQuestion(
      requiredRouteParam(req.params.bankId),
      requiredRouteParam(req.params.id),
      sub,
      role,
    );
    if (!bank) throw notFound('بانک سوال یافت نشد');
    if (!allowed) throw forbidden();
    if (!question) throw notFound('سوال یافت نشد');

    await prisma.question.delete({ where: { id: question.id } });
    res.status(204).end();
  }),
);

export default router;
