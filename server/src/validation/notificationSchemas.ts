import { z } from 'zod';

// The notifications endpoint returns at most 1,000 rows. Keep bulk operations
// within that same bound and reject malformed IDs before constructing a Prisma IN query.
export const markAllReadSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(128)).min(1).max(1000),
});
