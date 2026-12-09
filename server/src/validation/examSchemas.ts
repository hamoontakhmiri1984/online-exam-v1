import { z } from 'zod';

const multiAnswerScoringSchema = z.enum([
  'ALL_OR_NOTHING',
  'PARTIAL_CREDIT',
  'PARTIAL_WITH_PENALTY',
]);

// Stored with four decimal places; 0 means disabled and 1 means a full-question penalty.
const negativeMarkingPenaltySchema = z
  .number()
  .finite()
  .min(0)
  .max(1)
  .multipleOf(0.0001);

const examFields = {
  title: z.string().min(2),
  category: z.string().min(1),
  groupIds: z
    .array(z.string())
    .min(1, 'حداقل یک گروه رو برای آزمون انتخاب کن')
    .default([]),
  scheduledAt: z
    .string()
    .min(1)
    .refine((v) => !Number.isNaN(Date.parse(v)), 'تاریخ آزمون نامعتبر است'),
  durationMinutes: z.number().int().positive(),
  allowReview: z.boolean().default(true),
};

export const createExamSchema = z.object({
  ...examFields,
  multiAnswerScoring: multiAnswerScoringSchema.default('ALL_OR_NOTHING'),
  negativeMarkingPenalty: negativeMarkingPenaltySchema.default(0),
});

// Older clients may omit the new fields; updateExam preserves their current values.
export const updateExamSchema = z.object({
  ...examFields,
  multiAnswerScoring: multiAnswerScoringSchema.optional(),
  negativeMarkingPenalty: negativeMarkingPenaltySchema.optional(),
});
