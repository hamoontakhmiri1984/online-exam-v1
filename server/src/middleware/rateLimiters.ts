import { otpSendKey, otpVerifyKey } from '../lib/otpRateLimitKey';
import rateLimit from 'express-rate-limit';
import { RedisRateLimitStore } from '../lib/redisRateLimitStore';
import { rateLimitRedis } from '../lib/rateLimitRedis';
import { createGeneralApiRateLimiter } from './generalApiRateLimiter';
import { createUploadRateLimiter } from './uploadRateLimiters';

export const generalApiLimiter = createGeneralApiRateLimiter(
  new RedisRateLimitStore(rateLimitRedis, 'generalApi'),
);

// Per-account hourly quotas complement, rather than replace, in-flight limits.
export const videoUploadLimiter = createUploadRateLimiter(
  new RedisRateLimitStore(rateLimitRedis, 'videoUpload'),
  'video',
);
export const attachmentUploadLimiter = createUploadRateLimiter(
  new RedisRateLimitStore(rateLimitRedis, 'attachmentUpload'),
  'attachment',
);

// Successful logins do not consume the shared-IP failure budget.
export const authLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'auth'),
  passOnStoreError: false,
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'TOO_MANY_REQUESTS',
    error: 'تعداد تلاش‌های شما بیش از حد مجاز بود. کمی بعد دوباره امتحان کنید.',
  },
});

// Login permits five sends per window. Signup and recovery have their own resend cooldown.
export const otpSendLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'otpSend'),
  passOnStoreError: false,
  windowMs: 90 * 1000,
  max: (req) =>
    /^\/otp\/request\/?$/i.test(req.path) && req.body?.purpose === 'LOGIN'
      ? 5
      : 1,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: otpSendKey,
  // Failed validation/captcha/database requests did not send a usable code.
  // Hourly IP/identifier abuse limits remain enforced by otpAbuseGuard.
  skipFailedRequests: true,
  handler: (_req, res) => {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(Number(res.getHeader('Retry-After')) || 90),
    );
    res.status(429).json({
      code: 'TOO_MANY_REQUESTS',
      error: `برای درخواست دوبارهٔ کد، ${retryAfterSeconds.toLocaleString('fa-IR')} ثانیه صبر کنید.`,
      retryAfterSeconds,
    });
  },
});

export const otpVerifyLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'otpVerify'),
  passOnStoreError: false,
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: otpVerifyKey,
  message: {
    code: 'TOO_MANY_REQUESTS',
    error: 'تعداد تلاش‌های اشتباه بیش از حد مجاز بود.',
  },
});

// Username availability checks must not consume the login failure budget.
export const usernameCheckLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'usernameCheck'),
  passOnStoreError: false,
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'TOO_MANY_REQUESTS',
    error: 'تعداد درخواست‌ها بیش از حد مجاز بود. کمی صبر کن.',
  },
});

// Captcha refreshes use a separate budget from authentication attempts.
export const captchaLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'captcha'),
  passOnStoreError: false,
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'TOO_MANY_REQUESTS',
    error: 'تعداد درخواست‌ها بیش از حد مجاز بود. کمی صبر کن.',
  },
});

// Count failed join attempts per user so shared classroom IPs are not penalized.
export const joinGroupLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'joinGroup'),
  passOnStoreError: false,
  windowMs: 10 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.sub ?? req.ip ?? 'unknown',
  message: {
    code: 'TOO_MANY_REQUESTS',
    error:
      'تعداد تلاش‌های ناموفق بیش از حد مجاز بود. کمی بعد دوباره امتحان کن.',
  },
});

// Provider callbacks are public and each accepted request triggers an external verify call.
export const paymentCallbackLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'paymentCallback'),
  passOnStoreError: false,
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'TOO_MANY_REQUESTS',
    error: 'تعداد تلاش‌های تأیید پرداخت بیش از حد مجاز است؛ کمی صبر کنید.',
  },
});

export const checkoutLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'checkout'),
  passOnStoreError: false,
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.sub ?? req.ip ?? 'unknown',
  message: {
    code: 'TOO_MANY_REQUESTS',
    error:
      'تعداد درخواست‌های پرداخت بیش از حد مجاز بود. کمی بعد دوباره امتحان کن.',
  },
});

// Entry lookups count successful responses too, unlike password attempts.
export const authEntryLimiter = rateLimit({
  store: new RedisRateLimitStore(rateLimitRedis, 'authEntry'),
  passOnStoreError: false,
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'TOO_MANY_REQUESTS',
    error: 'تعداد درخواست‌ها بیش از حد مجاز است؛ کمی صبر کنید.',
  },
});

function createExamAttemptLimiter(
  scope: string,
  windowMs: number,
  max: number,
) {
  return rateLimit({
    store: new RedisRateLimitStore(rateLimitRedis, scope),
    passOnStoreError: false,
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const rawExamId = req.params.examId;
      const examId =
        typeof rawExamId === 'string' && rawExamId.length <= 128
          ? rawExamId.trim() || 'invalid'
          : 'invalid';
      return `${req.user?.sub ?? 'unknown'}:${examId}`;
    },
    message: {
      code: 'TOO_MANY_REQUESTS',
      error:
        'تعداد درخواست‌های آزمون بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.',
    },
  });
}

export const examAttemptStartLimiter = createExamAttemptLimiter(
  'examAttemptStart',
  10 * 60 * 1000,
  5,
);
export const examAttemptFinishLimiter = createExamAttemptLimiter(
  'examAttemptFinish',
  5 * 60 * 1000,
  10,
);
export const examAttemptAnswersLimiter = createExamAttemptLimiter(
  'examAttemptAnswers',
  60 * 1000,
  120,
);
export const examAttemptEventLimiter = createExamAttemptLimiter(
  'examAttemptEvent',
  60 * 1000,
  30,
);
