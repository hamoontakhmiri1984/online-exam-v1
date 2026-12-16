import { z } from 'zod';
import { routeIdSchema } from './routeParamsSchema';

const planIdSchema = z.enum(['free', 'gold', 'platinum', 'vip']);

export const selectPlanSchema = z.object({
  planId: planIdSchema,
});

// Read payment amounts from server-side plans, never the request body.
export const checkoutSchema = z.object({
  planId: planIdSchema,
});

export const assignPlanSchema = z.object({
  instructorId: routeIdSchema,
  planId: planIdSchema,
});

// Provider callback parameters are public input.
// Reject arrays, objects and oversized values.
export const paymentCallbackQuerySchema = z.object({
  Authority: z.string().max(128).optional().default(''),
  Status: z.string().max(16).optional().default(''),
});
