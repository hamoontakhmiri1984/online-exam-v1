import { isIP } from 'node:net';
import { URL } from 'node:url';
import type { Request } from 'express';
import rateLimit, { type Store } from 'express-rate-limit';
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

const IPV6_SUBNET_PREFIX_BITS = 56;

function ipRateLimitKey(ip: string): string {
  const family = isIP(ip);
  if (family !== 6) return ip;

  try {
    // WHATWG URL canonicalizes compressed and expanded IPv6 spellings.
    let address = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
    // Normalize IPv4-mapped IPv6 tails into the equivalent two hexadecimal groups.
    if (address.includes('.')) {
      const lastColon = address.lastIndexOf(':');
      const octets = address.slice(lastColon + 1).split('.').map(Number);
      if (
        octets.length !== 4 ||
        octets.some((part) => part < 0 || part > 255)
      ) {
        return ip;
      }
      const high =
        (((octets[0] ?? 0) << 8) | (octets[1] ?? 0)).toString(16);
      const low =
        (((octets[2] ?? 0) << 8) | (octets[3] ?? 0)).toString(16);
      address = `${address.slice(0, lastColon + 1)}${high}:${low}`;
    }

    const [leftPart, rightPart = ''] = address.split('::');
    const left = leftPart ? leftPart.split(':') : [];
    const right = rightPart ? rightPart.split(':') : [];
    const missingGroups = 8 - left.length - right.length;
    if (missingGroups < 0) return ip;
    const groups = [
      ...left,
      ...Array.from({ length: missingGroups }, () => '0'),
      ...right,
    ].map((group) => Number.parseInt(group || '0', 16));
    if (
      groups.length !== 8 ||
      groups.some(
        (group) =>
          !Number.isInteger(group) || group < 0 || group > 0xffff,
      )
    ) {
      return ip;
    }

    // Group the IPv6 /56 subnet, preventing easy rotation across adjacent /128s.
    const firstThreeGroups = groups
      .slice(0, 3)
      .map((group) => group.toString(16));
    const fourthGroup = ((groups[3] ?? 0) & 0xff00).toString(16);
    return `${firstThreeGroups.join(':')}:${fourthGroup}::/${IPV6_SUBNET_PREFIX_BITS}`;
  } catch {
    return ip;
  }
}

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

  return req.ip ? `ip:${ipRateLimitKey(req.ip)}` : 'ip:unknown';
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
    keyGenerator: (req) => getGeneralApiRateLimitBucketKey(req),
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
