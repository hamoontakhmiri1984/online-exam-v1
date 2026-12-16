import { z } from 'zod';
import { objectKeySchema } from '../lib/objectKeys';
import { routeIdSchema } from './routeParamsSchema';
import {
  attachmentFileNameSchema,
  attachmentFileSizeSchema,
} from './uploadSchemas';

// Accept only HTTP(S) links; uploaded videos use private object keys.
export const videoLinkSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .transform((value) =>
    /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`,
  )
  .refine((value) => {
    try {
      const u = new URL(value);
      return (
        (u.protocol === 'https:' || u.protocol === 'http:') &&
        u.hostname.includes('.') &&
        !u.username &&
        !u.password
      );
    } catch {
      return false;
    }
  }, 'لینک ویدیو نامعتبر است');

export const videoSourceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('link'), url: videoLinkSchema }),
  z.object({
    type: z.literal('upload'),
    fileName: attachmentFileNameSchema,
    objectKey: objectKeySchema('lesson-videos'),
  }),
]);

export const attachmentSchema = z.object({
  id: routeIdSchema.optional(),
  fileName: attachmentFileNameSchema,
  objectKey: objectKeySchema('lesson-attachments'),
  fileSize: attachmentFileSizeSchema,
});

export const createSessionSchema = z.object({
  category: z.string().min(1),
  groupIds: z
    .array(routeIdSchema)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'شناسه گروه تکراری است')
    .default([]),
  title: z.string().min(2),
  description: z.string().trim().default(''),
  video: videoSourceSchema,
  attachments: z.array(attachmentSchema).max(100).default([]),
});


export const lessonSessionGroupQuerySchema = z.object({
  groupId: z.preprocess(
    (value) => (value === '' ? undefined : value),
    routeIdSchema.optional(),
  ),
});

export const updateSessionSchema = createSessionSchema;
