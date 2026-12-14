import { z } from 'zod';

export const instructorStatusQuerySchema = z.object({
  status: z.preprocess(
    (value) => (value == null || value === '' ? 'Pending' : value),
    z.enum(['Pending', 'Approved', 'Rejected']),
  ),
});

export const instructorIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});
