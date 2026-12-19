import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

import { AppError } from '../src/lib/errors';
import { redis } from '../src/lib/redis';
import { waitForRedis } from '../src/lib/redisConnection';
import {
  assertOtpSendAllowed,
  assertOtpVerifyCaptcha,
  rememberLoginOtpChallenge,
} from '../src/lib/otpAbuseGuard';
import { unavailable } from './helpers/serviceGuard';

let ready = false;
const cleanupKeys = new Set<string>();

const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const currentIpKey = (ip: string) =>
  `otp:send:v2:ip:${hash(ip)}`;
const currentIdentifierKey = (identifier: string) =>
  `otp:send:v2:id:${hash(identifier)}`;
const legacyIpKey = (ip: string) => `otp:send:ip:${ip}`;
const legacyIdentifierKey = (identifier: string) =>
  `otp:send:id:${identifier}`;
const loginProofKey = (ip: string, identifier: string) =>
  `otp:captcha:login:${hash(JSON.stringify([ip, identifier]))}`;

function track(...keys: string[]) {
  for (const key of keys) cleanupKeys.add(key);
}

before(async () => {
  try {
    await waitForRedis(redis, 3_000);
    ready = true;
  } catch {
    ready = false;
  }
});

after(async () => {
  if (ready && cleanupKeys.size > 0) {
    await redis.del([...cleanupKeys]).catch(() => undefined);
  }
});

test('OTP abuse counters migrate legacy keys to hashed keys and preserve the remaining TTL', async (t) => {
  if (!ready) return unavailable(t, 'Redis unavailable');

  const ip = 'otp-test-ip-' + randomUUID();
  const identifier = 'otp-test-' + randomUUID() + '@example.invalid';
  const oldIp = legacyIpKey(ip);
  const oldIdentifier = legacyIdentifierKey(identifier);
  const newIp = currentIpKey(ip);
  const newIdentifier = currentIdentifierKey(identifier);
  track(oldIp, oldIdentifier, newIp, newIdentifier);

  await redis.set(oldIp, '2', { EX: 1_800 });
  await redis.set(oldIdentifier, '3', { EX: 900 });

  await assertOtpSendAllowed({ ip, identifier });

  assert.equal(await redis.get(newIp), '3');
  assert.equal(await redis.get(newIdentifier), '4');
  assert.equal(await redis.exists(oldIp), 0);
  assert.equal(await redis.exists(oldIdentifier), 0);

  const ipTtl = await redis.ttl(newIp);
  const identifierTtl = await redis.ttl(newIdentifier);
  assert.ok(ipTtl > 0 && ipTtl <= 1_800);
  assert.ok(identifierTtl > 0 && identifierTtl <= 900);
  assert.equal(newIp.includes(ip), false);
  assert.equal(newIdentifier.includes(identifier), false);
});

test('OTP abuse counter repairs a legacy counter that was left without TTL', async (t) => {
  if (!ready) return unavailable(t, 'Redis unavailable');

  const ip = 'otp-orphan-ip-' + randomUUID();
  const identifier = 'otp-orphan-' + randomUUID() + '@example.invalid';
  const oldIp = legacyIpKey(ip);
  const newIp = currentIpKey(ip);
  track(oldIp, newIp, currentIdentifierKey(identifier));

  // Simulate the old INCR / EXPIRE interruption window.
  await redis.set(oldIp, '5');
  assert.equal(await redis.ttl(oldIp), -1);

  await assert.rejects(
    assertOtpSendAllowed({ ip, identifier }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400 &&
      Boolean(error.details?.captchaRequired),
  );

  assert.equal(await redis.get(newIp), '6');
  assert.ok((await redis.ttl(newIp)) > 0);
  assert.equal(await redis.exists(oldIp), 0);
});

test('concurrent OTP send attempts use atomic counters and retain existing limits', async (t) => {
  if (!ready) return unavailable(t, 'Redis unavailable');

  const ip = 'otp-concurrent-ip-' + randomUUID();
  const identifier = 'otp-concurrent-' + randomUUID() + '@example.invalid';
  const ipKey = currentIpKey(ip);
  const identifierKey = currentIdentifierKey(identifier);
  track(ipKey, identifierKey);

  await Promise.all(
    Array.from({ length: 5 }, () =>
      assertOtpSendAllowed({ ip, identifier }),
    ),
  );

  assert.equal(await redis.get(ipKey), '5');
  assert.equal(await redis.get(identifierKey), '5');
  assert.ok((await redis.ttl(ipKey)) > 0);
  assert.ok((await redis.ttl(identifierKey)) > 0);

  await assert.rejects(
    assertOtpSendAllowed({ ip, identifier }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400 &&
      Boolean(error.details?.captchaRequired),
  );
  assert.equal(await redis.get(ipKey), '6');
});

test('verified login captcha proof stays bound to its hashed IP and identifier pair', async (t) => {
  if (!ready) return unavailable(t, 'Redis unavailable');

  const ip = 'otp-proof-ip-' + randomUUID();
  const otherIp = 'otp-proof-other-ip-' + randomUUID();
  const identifier = 'otp-proof-' + randomUUID() + '@example.invalid';
  const otherIdentifier = 'otp-proof-other-' + randomUUID() + '@example.invalid';
  const ipKey = currentIpKey(ip);
  const otherIpKey = currentIpKey(otherIp);
  const oldOtherIpKey = legacyIpKey(otherIp);
  const proofKey = loginProofKey(ip, identifier);
  track(ipKey, otherIpKey, oldOtherIpKey, proofKey);

  await redis.set(ipKey, '6', { EX: 3_600 });
  await redis.set(oldOtherIpKey, '6', { EX: 3_600 });
  await rememberLoginOtpChallenge(ip, identifier);

  assert.equal(await redis.exists(proofKey), 1);
  assert.equal(proofKey.includes(ip), false);
  assert.equal(proofKey.includes(identifier), false);

  await assertOtpVerifyCaptcha({ ip, identifier });

  await assert.rejects(
    assertOtpVerifyCaptcha({ ip, identifier: otherIdentifier }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400 &&
      Boolean(error.details?.captchaRequired),
  );

  await assert.rejects(
    assertOtpVerifyCaptcha({ ip: otherIp, identifier }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400 &&
      Boolean(error.details?.captchaRequired),
  );
  assert.equal(await redis.get(otherIpKey), '6');
  assert.equal(await redis.exists(oldOtherIpKey), 0);
});
