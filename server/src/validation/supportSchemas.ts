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
