import { z } from 'zod';
import { objectKeySchema } from '../lib/objectKeys';
import { routeIdSchema } from './routeParamsSchema';
import {
  attachmentFileNameSchema,
  attachmentFileSizeSchema,
} from './uploadSchemas';

const youtubeHosts = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
]);
const aparatHosts = new Set(['aparat.com', 'www.aparat.com']);

function isSupportedVideoLink(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port
    ) {
      return false;
    }

    if (youtubeHosts.has(hostname)) {
      const id =
        hostname === 'youtu.be'
          ? url.pathname.match(/^\/([\w-]+)\/?$/)?.[1]
          : url.pathname === '/watch'
            ? url.searchParams.get('v')
            : url.pathname.match(
                /^\\/(?:shorts|live|embed)\\/([\\w-]+)\\/?$/,
              )?.[1];

      return Boolean(id && /^[\w-]{1,128}$/.test(id));
    }

    if (aparatHosts.has(hostname)) {
      const id = url.pathname.match(/^\/(?:v|video)\/([\w-]+)\/?$/)?.[1];
      return Boolean(id);
    }

    return false;
  } catch {
    return false;
  }
}

// Allow only HTTPS YouTube/Aparat embeds; uploaded videos use private object keys.
export const videoLinkSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .transform((value) =>
    /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`,
  )
  .refine(
    isSupportedVideoLink,
    'فقط لینک HTTPS یوتیوب یا آپارات پذیرفته می‌شود',
  );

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
    .refine((ids) => new Set(ids).size === ids.length, 'شناسه گروه تکراری است')
    .default([]),
  title: z.string().min(2),
  description: z.string().trim().default(''),
  video: videoSourceSchema,
  attachments: z.array(attachmentSchema).default([]),
});

export const lessonSessionGroupQuerySchema = z.object({
  groupId: z.preprocess(
    (value) => (value === '' ? undefined : value),
    routeIdSchema.optional(),
  ),
});

export const updateSessionSchema = createSessionSchema;
