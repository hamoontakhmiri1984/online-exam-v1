import { z } from 'zod';

// Keep API metadata aligned with the PDF attachment upload endpoint.
export const MAX_ATTACHMENT_SIZE_BYTES = 20 * 1024 * 1024;

export const attachmentFileNameSchema = z.string().trim().min(1).max(255);

export const attachmentFileSizeSchema = z
  .number()
  .int()
  .nonnegative()
  .max(MAX_ATTACHMENT_SIZE_BYTES);
