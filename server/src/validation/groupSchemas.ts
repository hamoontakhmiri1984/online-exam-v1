import { z } from 'zod';
import { routeIdSchema } from './routeParamsSchema';

export const groupCardColorSchema = z.enum([
  'Default',
  'Stone',
  'BlueGray',
  'Sage',
  'Sand',
  'Lavender',
  'Teal',
]);

const studentIdsSchema = z
  .array(routeIdSchema)
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length, 'شناسه دانشجو تکراری است')
  .default([]);

export const createGroupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().min(1),
  studentIds: studentIdsSchema,
  instructorId: routeIdSchema.optional(),
  cardColor: groupCardColorSchema.optional(),
});

export const updateGroupSchema = z.object({
  name: z.string().min(2),
  category: z.string().min(1),
  studentIds: studentIdsSchema,
  cardColor: groupCardColorSchema.optional(),
});

export const joinGroupSchema = z.object({
  joinCode: z.string().min(4).max(32),
});
