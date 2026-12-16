import { z } from 'zod';

// Accept only bounded, non-empty route identifiers before they reach Prisma.
export const routeIdSchema = z.string().trim().min(1).max(128);
