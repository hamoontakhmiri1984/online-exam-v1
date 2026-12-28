import { logEvent } from '../lib/logger';
import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_RESET_SECRET: z.string().default(''),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  GOOGLE_CLIENT_ID: z.string().default(''),
  PORT: z.string().default('4000'),
  SENTRY_DSN: z.union([z.literal(''), z.string().url()]).default(''),
  METRICS_TOKEN: z.union([z.literal(''), z.string().min(32)]).default(''),
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  // A production-mode staging deployment may use the payment sandbox only
  // when the deployment identity is explicitly set by the staging deployer.
  DEPLOYMENT_ENV: z.enum(['staging', 'production']).optional(),

  KAVENEGAR_API_KEY: z.string().default(''),
  RESEND_API_KEY: z.string().default(''),
  OTP_EMAIL_FROM: z.union([z.literal(''), z.string().email()]).default(''),
  CLIENT_URL: z.string().default('http://localhost:5173'),

  // Set the trusted proxy count to match the deployment topology.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  ZARINPAL_MERCHANT_ID: z
    .string()
    .default('00000000-0000-0000-0000-000000000000'),
  ZARINPAL_SANDBOX: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
  // Public backend origin used for payment callbacks.
  SERVER_URL: z.string().default('http://localhost:4000'),

  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY_ID: z.string().default('minioadmin'),
  S3_SECRET_ACCESS_KEY: z.string().default('minioadmin'),
  S3_BUCKET: z.string().default('exam-platform-uploads'),
  // MinIO uses path-style bucket addressing.
  S3_FORCE_PATH_STYLE: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
  SIGNED_URL_EXPIRES_IN: z
    .string()
    .regex(/^[0-9]+$/, 'SIGNED_URL_EXPIRES_IN must be integer seconds')
    .default('300')
    .transform(Number)
    .pipe(z.number().int().min(1).max(604800)),

  // Public origin for blog/CMS assets; private lesson files use signed URLs.
  S3_PUBLIC_BASE_URL: z.string().default(''),
});

const parsedEnv = envSchema.parse(process.env);

if (
  parsedEnv.DEPLOYMENT_ENV === 'staging' &&
  parsedEnv.NODE_ENV !== 'production'
) {
  throw new Error('DEPLOYMENT_ENV=staging requires NODE_ENV=production');
}

if (parsedEnv.RESEND_API_KEY || parsedEnv.NODE_ENV === 'production') {
  const domain = parsedEnv.OTP_EMAIL_FROM.split('@')[1]?.toLowerCase();
  if (
    !domain ||
    ['yourdomain.com', 'example.com', 'example.org', 'example.net'].includes(
      domain,
    ) ||
    domain.endsWith('.test') ||
    domain.endsWith('.invalid')
  ) {
    throw new Error('OTP_EMAIL_FROM must use your verified sender domain');
  }
}

// Staging inherits production security checks; only its explicitly selected
// deployment identity may use the payment sandbox.
if (parsedEnv.NODE_ENV === 'production') {
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
    const value = parsedEnv[key].trim();
    if (
      /^(replace[-_ ]with|change[-_ ]?me|placeholder)/i.test(value) ||
      /^(.)\1+$/.test(value)
    ) {
      throw new Error(`${key} must be a random production secret`);
    }
  }
  const resetSecret = parsedEnv.JWT_RESET_SECRET.trim();
  if (
    resetSecret.length < 32 ||
    /^(replace[-_ ]with|change[-_ ]?me|placeholder)/i.test(resetSecret) ||
    /^(.)\1+$/.test(resetSecret)
  ) {
    throw new Error(
      'JWT_RESET_SECRET must be a random production secret of at least 32 characters',
    );
  }
  if (
    new Set([
      parsedEnv.JWT_ACCESS_SECRET,
      parsedEnv.JWT_REFRESH_SECRET,
      resetSecret,
    ]).size !== 3
  ) {
    throw new Error(
      'Access, refresh, and reset signing secrets must be different',
    );
  }
  for (const key of ['S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
    if (
      !parsedEnv[key].trim() ||
      parsedEnv[key].trim().toLowerCase() === 'minioadmin'
    ) {
      throw new Error(
        `${key} must be configured with non-default credentials in production`,
      );
    }
  }
  const origin = new URL(parsedEnv.CLIENT_URL);
  const host = origin.hostname.toLowerCase().replace(/\.$/, '');
  if (
    origin.protocol !== 'https:' ||
    origin.username ||
    origin.password ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    host === '[::]' ||
    /^\[::ffff:7f[0-9a-f]{2}:/.test(host) ||
    host === '0.0.0.0' ||
    /^127\./.test(host) ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  ) {
    throw new Error('CLIENT_URL must be a public HTTPS origin in production');
  }
  if (
    parsedEnv.ZARINPAL_SANDBOX &&
    parsedEnv.DEPLOYMENT_ENV !== 'staging'
  ) {
    throw new Error(
      'ZARINPAL_SANDBOX فقط در محیط staging مجاز است؛ production باید از درگاه واقعی استفاده کند',
    );
  }
  if (
    parsedEnv.ZARINPAL_MERCHANT_ID === '00000000-0000-0000-0000-000000000000'
  ) {
    throw new Error('ZARINPAL_MERCHANT_ID در production باید مرچنت واقعی باشه');
  }

  if (parsedEnv.TRUST_PROXY === 0) {
    logEvent(
      'warn',
      'هشدار: TRUST_PROXY=0 در production. اگه پشت proxy/load balancer هستی باید ۱ (یا تعداد proxy ها) باشه.',
    );
  }
}

export const env = parsedEnv;
