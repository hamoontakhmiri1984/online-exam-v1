import { z } from 'zod';

const answerQuestionIdSchema = z
  .string()
  .min(1)
  .max(128)
  .refine((value) => value.trim() === value);

const answerOptionIndexSchema = z.number().int().min(0).max(9);
const answerValue = z.union([
  answerOptionIndexSchema,
  z
    .array(answerOptionIndexSchema)
    .max(10)
    .refine((indexes) => new Set(indexes).size === indexes.length),
]);
const answersShape = z.record(answerQuestionIdSchema, answerValue);

export const finishAttemptSchema = z.object({ answers: answersShape });

// Accept only increasing autosave revisions to prevent stale writes from replacing newer answers.
export const autosaveAnswersSchema = z.object({
  answers: answersShape,
  revision: z.number().int().min(1).max(2_147_483_647),
});

export const attemptEventSchema = z.object({
  type: z.enum([
    'TAB_HIDDEN',
    'FULLSCREEN_EXIT',
    'WINDOW_BLUR',
    'COPY_ATTEMPT',
    'PASTE_ATTEMPT',
  ]),
});
