import { z } from 'zod';
import { routeIdSchema } from './routeParamsSchema';

export const supportTicketInputSchema = z
  .object({
    subject: z.string().trim().min(3).max(160),
    category: z.enum(['Technical', 'Exams', 'Payments', 'Account', 'Other']),
    priority: z.enum(['Low', 'Normal', 'High', 'Urgent']).default('Normal'),
    body: z.string().trim().min(5).max(2000),
    assignedInstructorId: routeIdSchema.optional(),
    studentId: routeIdSchema.optional(),
  })
  .strict();

const supportPageSchema = z.preprocess(
  (value) => (value === undefined || value === '' ? '0' : value),
  z
    .string()
    .regex(/^\\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(10000)),
);

export const supportPageQuerySchema = z.object({
  page: supportPageSchema,
});
