import rateLimit, { type Store } from 'express-rate-limit';
import type { Request } from 'express';

export const UPLOAD_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

export const UPLOAD_RATE_LIMITS = {
  video: 10,
  attachment: 40,
} as const;

export type UploadRateLimitKind = keyof typeof UPLOAD_RATE_LIMITS;

const UPLOAD_RATE_LIMIT_ERRORS: Record<UploadRateLimitKind, string> = {
  video:
    'سقف آپلود ویدیو برای این حساب در یک ساعت گذشته تکمیل شده است. کمی بعد دوباره تلاش کنید.',
  attachment:
    'سقف آپلود فایل‌های PDF برای این حساب در یک ساعت گذشته تکمیل شده است. کمی بعد دوباره تلاش کنید.',
};

// The route requires authentication and role authorization before this limiter.
// Keep the IP fallback defensive for isolated middleware use and future reuse.
export function getUploadRateLimitKey(req: Request): string {
  const userId = (req as Request & { user?: { sub?: unknown } }).user?.sub;
  return typeof userId === 'string' && userId.length > 0
    ? `user:${userId}`
    : `ip:${req.ip || 'unknown'}`;
}

export function createUploadRateLimiter(
  store: Store,
  kind: UploadRateLimitKind,
) {
  return rateLimit({
    store,
    passOnStoreError: false,
    windowMs: UPLOAD_RATE_LIMIT_WINDOW_MS,
    max: UPLOAD_RATE_LIMITS[kind],
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUploadRateLimitKey,
    handler: (_req, res) => {
      res.status(429).json({
        code: 'TOO_MANY_REQUESTS',
        error: UPLOAD_RATE_LIMIT_ERRORS[kind],
      });
    },
  });
}
