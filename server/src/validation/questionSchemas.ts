import { z } from 'zod';
import { routeIdSchema } from './routeParamsSchema';

const questionTypeSchema = z.enum(['SINGLE', 'MULTI', 'TRUE_FALSE']);

export const createQuestionSchema = z
  .object({
    text: z.string().min(2).max(5000),
    options: z.array(z.string().min(1).max(1000)).min(2).max(10),
    correctOptionIndex: z.number().int().min(0),
    correctOptionIndexes: z.array(z.number().int().min(0)).max(10).optional(),
    type: questionTypeSchema.default('SINGLE'),
    difficulty: z.enum(['Easy', 'Medium', 'Hard']).default('Medium'),
  })
  .superRefine((data, ctx) => {
    const correctIndexes = data.correctOptionIndexes ?? [
      data.correctOptionIndex,
    ];
    const uniqueIndexes = new Set(correctIndexes);

    if (uniqueIndexes.size !== correctIndexes.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'گزینه پاسخ صحیح نمی‌تواند تکراری باشد',
        path: ['correctOptionIndexes'],
      });
    }

    if (correctIndexes.some((index) => index >= data.options.length)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'همه پاسخ‌های صحیح باید به گزینه موجود اشاره کنند',
        path: ['correctOptionIndexes'],
      });
    }

    if (!correctIndexes.includes(data.correctOptionIndex)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'پاسخ سازگار با نسخه قدیمی باید یکی از پاسخ‌های صحیح باشد',
        path: ['correctOptionIndex'],
      });
    }

    if (data.type === 'SINGLE' && correctIndexes.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'در سؤال تک‌پاسخی دقیقاً یک گزینه باید صحیح باشد',
        path: ['correctOptionIndexes'],
      });
    }

    if (data.type === 'MULTI' && correctIndexes.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'در سؤال چندپاسخی دست‌کم دو گزینه صحیح انتخاب کنید',
        path: ['correctOptionIndexes'],
      });
    }

    if (data.type === 'TRUE_FALSE') {
      if (data.options.length !== 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'سؤال درست/نادرست باید دقیقاً دو گزینه داشته باشد',
          path: ['options'],
        });
      }
      if (correctIndexes.length !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'در سؤال درست/نادرست فقط یک پاسخ صحیح انتخاب کنید',
          path: ['correctOptionIndexes'],
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    correctOptionIndexes: data.correctOptionIndexes ?? [
      data.correctOptionIndex,
    ],
  }));

export const updateQuestionSchema = createQuestionSchema;

export const bulkQuestionsSchema = z
  .array(createQuestionSchema)
  .min(1)
  .max(500);

export const addBankQuestionsToExamSchema = z.object({
  questionIds: z
    .array(routeIdSchema)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'سوال تکراری در انتخاب وجود دارد',
    }),
});
