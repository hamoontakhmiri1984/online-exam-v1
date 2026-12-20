import type { Request } from 'express';
import rateLimit, { ipKeyGenerator, type Store } from 'express-rate-limit';
import { verifyAccessToken, type AccessTokenPayload } from '../lib/jwt';

export const GENERAL_API_RATE_LIMITS = {
  windowMs: 60_000,
  generalMax: 600,
  examAttemptMax: 3_600,
  publicReadMax: 120,
} as const;

export type GeneralApiRateLimitLimits = {
  windowMs: number;
  generalMax: number;
  examAttemptMax: number;
  publicReadMax: number;
};

type RateLimitRequest = Pick<
  Request,
  'headers' | 'ip' | 'method' | 'path'
>;
type AccessTokenVerifier = (
  token: string,
) => Pick<AccessTokenPayload, 'sub'>;

const HEALTH_OR_METRICS_PATH = /^\/(?:health|metrics)(?:\/|$)/i;
const EXAM_ATTEMPT_PATH = /^\/exams\/[^/]+\/attempts(?:\/|$)/i;
// Blog public endpoints are the listing and one-segment published post slug.
// The /admin subtree must keep the ordinary authenticated API budget.
const PUBLIC_BLOG_READ_PATH =
  /^\/blog(?:\/(?!admin(?:\/|$))[^/]+)?\/?$/i;
const PUBLIC_CMS_READ_PATH = /^\/cms\/?$/i;

const verifiedUserIds = new WeakMap<object, string | null>();

function getBearerToken(req: RateLimitRequest): string | null {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string') return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  return match?.[1] ?? null;
}

function getVerifiedUserId(
  req: RateLimitRequest,
  verifyToken: AccessTokenVerifier,
): string | null {
  const canCache = verifyToken === verifyAccessToken;
  if (canCache && verifiedUserIds.has(req)) {
    return verifiedUserIds.get(req) ?? null;
  }

  const token = getBearerToken(req);
  let userId: string | null = null;
  if (token) {
    try {
      const payload = verifyToken(token);
      if (typeof payload.sub === 'string' && payload.sub.length > 0) {
        userId = payload.sub;
      }
    } catch {
      // Invalid, expired or incorrectly signed tokens fall back to the IP bucket.
    }
  }

  if (canCache) verifiedUserIds.set(req, userId);
  return userId;
}

/**
 * Verifies the access-token signature/expiry only to choose a rate-limit key.
 * Authentication and session/revocation checks remain exclusively in requireAuth.
 */
export function getGeneralApiRateLimitKey(
  req: RateLimitRequest,
  verifyToken: AccessTokenVerifier = verifyAccessToken,
): string {
  const userId = getVerifiedUserId(req, verifyToken);
  if (userId) return `user:${userId}`;

  return req.ip ? `ip:${ipKeyGenerator(req.ip)}` : 'ip:unknown';
}

export function isExamAttemptRequest(req: Pick<Request, 'path'>): boolean {
  return EXAM_ATTEMPT_PATH.test(req.path);
}

export function isUnauthenticatedPublicContentRead(
  req: RateLimitRequest,
  verifyToken: AccessTokenVerifier = verifyAccessToken,
): boolean {
  if (req.method !== 'GET') return false;
  const isPublicContentPath =
    PUBLIC_BLOG_READ_PATH.test(req.path) ||
    PUBLIC_CMS_READ_PATH.test(req.path);
  return isPublicContentPath && getVerifiedUserId(req, verifyToken) === null;
}

export function shouldSkipGeneralApiRateLimit(
  req: Pick<Request, 'path'>,
): boolean {
  return HEALTH_OR_METRICS_PATH.test(req.path);
}

export function getGeneralApiRateLimitMax(
  req: RateLimitRequest,
  verifyToken: AccessTokenVerifier = verifyAccessToken,
  limits: GeneralApiRateLimitLimits = GENERAL_API_RATE_LIMITS,
): number {
  if (isExamAttemptRequest(req)) return limits.examAttemptMax;
  if (isUnauthenticatedPublicContentRead(req, verifyToken)) {
    return limits.publicReadMax;
  }
  return limits.generalMax;
}

export function getGeneralApiRateLimitBucketKey(
  req: RateLimitRequest,
  verifyToken: AccessTokenVerifier = verifyAccessToken,
): string {
  const bucket = isExamAttemptRequest(req)
    ? 'exam-attempt'
    : isUnauthenticatedPublicContentRead(req, verifyToken)
      ? 'public-read'
      : 'api';
  return `${bucket}:${getGeneralApiRateLimitKey(req, verifyToken)}`;
}

export function createGeneralApiRateLimiter(
  store: Store,
  overrides: Partial<GeneralApiRateLimitLimits> = {},
) {
  const limits = { ...GENERAL_API_RATE_LIMITS, ...overrides };

  return rateLimit({
    store,
    passOnStoreError: false,
    windowMs: limits.windowMs,
    max: (req) => getGeneralApiRateLimitMax(req, verifyAccessToken, limits),
    keyGenerator: getGeneralApiRateLimitBucketKey,
    skip: shouldSkipGeneralApiRateLimit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        code: 'TOO_MANY_REQUESTS',
        error:
          'تعداد درخواست‌های شما بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.',
      });
    },
  });
}
