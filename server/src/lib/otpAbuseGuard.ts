import { redis } from './redis';
import { createHash } from 'node:crypto';
import { verifyCaptcha } from './captcha';
import { AppError } from './errors';
import { durationToSeconds } from './duration';

const WINDOW = '1h';
const IP_CAPTCHA_AFTER = 5;
const IP_HARD_LIMIT = 60;
const IDENTIFIER_HARD_LIMIT = 8;

const TOO_MANY_MESSAGE =
  'تعداد درخواست کد بیش از حد مجازه. بعداً دوباره تلاش کن.';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const ipKey = (ip: string) => `otp:send:v2:ip:${digest(ip)}`;
const identifierKey = (identifier: string) =>
  `otp:send:v2:id:${digest(identifier)}`;
const legacyIpKey = (ip: string) => `otp:send:ip:${ip}`;
const legacyIdentifierKey = (identifier: string) =>
  `otp:send:id:${identifier}`;
const verifiedSendKey = (ip: string, identifier: string) =>
  `otp:captcha:login:${digest(JSON.stringify([ip, identifier]))}`;

const INCREMENT_WITH_EXPIRY_SCRIPT = [
  "local count = redis.call('INCR', KEYS[1])",
  "local ttl = redis.call('TTL', KEYS[1])",
  "if ttl < 0 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1])) end",
  'return count',
].join('\n');

/** Proof is scoped to this IP and identifier, and cannot be used to request more OTPs. */
export async function rememberLoginOtpChallenge(
  ip: string,
  identifier: string,
): Promise<void> {
  await redis.set(verifiedSendKey(ip, identifier), '1', { EX: 120 });
}

async function migrateLegacyCounter(
  key: string,
  legacyKey: string,
): Promise<void> {
  const legacyCount = await redis.get(legacyKey);
  if (legacyCount === null) return;

  const parsedLegacyCount = Number(legacyCount);
  if (!Number.isSafeInteger(parsedLegacyCount) || parsedLegacyCount < 0) {
    throw new AppError(503, 'سرویس کنترل درخواست موقتاً در دسترس نیست');
  }

  const legacyTtl = await redis.ttl(legacyKey);
  if (legacyTtl !== -2) {
    await redis.set(key, String(parsedLegacyCount), {
      NX: true,
      EX: legacyTtl > 0 ? legacyTtl : durationToSeconds(WINDOW),
    });
  }
  await redis.del(legacyKey);
}

async function bump(key: string, legacyKey: string): Promise<number> {
  await migrateLegacyCounter(key, legacyKey);

  // INCR and TTL repair must be one atomic operation. If a previous process
  // stopped after INCR, the next request cannot leave a permanent counter.
  const result = await redis.eval(INCREMENT_WITH_EXPIRY_SCRIPT, {
    keys: [key],
    arguments: [String(durationToSeconds(WINDOW))],
  });
  const count = Number(result);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new AppError(503, 'سرویس کنترل درخواست موقتاً در دسترس نیست');
  }
  return count;
}

export type OtpSendGuardInput = {
  ip: string;
  identifier: string;
  captchaId?: string;
  captchaAnswer?: string;
};

export async function assertOtpSendAllowed(
  input: OtpSendGuardInput,
): Promise<void> {
  const ipCount = await bump(ipKey(input.ip), legacyIpKey(input.ip));

  if (ipCount > IP_HARD_LIMIT) {
    throw new AppError(429, TOO_MANY_MESSAGE);
  }

  if (ipCount > IP_CAPTCHA_AFTER) {
    if (!input.captchaId || !input.captchaAnswer) {
      throw new AppError(
        400,
        'برای ادامه لازمه کد تصویر امنیتی رو هم وارد کنی',
        { captchaRequired: true },
      );
    }

    const valid = await verifyCaptcha(input.captchaId, input.captchaAnswer);

    if (!valid) {
      throw new AppError(400, 'کد تصویر امنیتی اشتباهه یا منقضی شده', {
        captchaRequired: true,
      });
    }
  }

  // Validate captcha before spending the target identifier's OTP allowance.
  const identifierCount = await bump(
    identifierKey(input.identifier),
    legacyIdentifierKey(input.identifier),
  );

  if (identifierCount > IDENTIFIER_HARD_LIMIT) {
    throw new AppError(429, TOO_MANY_MESSAGE);
  }
}

// Apply the same captcha requirement to OTP verification as to issuance.
export async function assertOtpVerifyCaptcha(input: {
  ip: string;
  captchaId?: string;
  captchaAnswer?: string;
  identifier: string;
}): Promise<void> {
  const counterKey = ipKey(input.ip);
  await migrateLegacyCounter(counterKey, legacyIpKey(input.ip));
  if (await redis.get(verifiedSendKey(input.ip, input.identifier))) return;
  const raw = await redis.get(counterKey);
  const count = raw === null ? 0 : Number(raw);

  if (!(count > IP_CAPTCHA_AFTER)) return;

  if (!input.captchaId || !input.captchaAnswer) {
    throw new AppError(400, 'برای ادامه لازمه کد تصویر امنیتی رو هم وارد کنی', {
      captchaRequired: true,
    });
  }

  const valid = await verifyCaptcha(input.captchaId, input.captchaAnswer);

  if (!valid) {
    throw new AppError(400, 'کد تصویر امنیتی اشتباهه یا منقضی شده', {
      captchaRequired: true,
    });
  }
}
