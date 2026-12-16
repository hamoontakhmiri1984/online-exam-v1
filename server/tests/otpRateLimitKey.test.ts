import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';

import { otpSendKey, otpVerifyKey } from '../src/lib/otpRateLimitKey';

function request(
  identifier: unknown,
  purpose: unknown = 'LOGIN',
  path = '/otp/request',
  ip = '127.0.0.1',
): Request {
  return {
    body: { identifier, purpose },
    path,
    ip,
  } as unknown as Request;
}

test('OTP rate-limit keys normalize equivalent identifiers', () => {
  assert.equal(
    otpSendKey(request(' User@Example.com ')),
    otpSendKey(request('user@example.com')),
  );
  assert.equal(
    otpVerifyKey(request(' User@Example.com ', 'LOGIN', '/otp/verify')),
    otpVerifyKey(request('user@example.com', 'RESET_PASSWORD', '/otp/verify')),
  );
});

test('OTP rate-limit keys collapse malformed and oversized identifiers', () => {
  const invalidKey = otpVerifyKey(
    request('x'.repeat(255), 'LOGIN', '/otp/verify'),
  );

  for (const identifier of [
    'x'.repeat(1_000_000),
    ['user@example.com'],
    { value: 'user@example.com' },
    undefined,
  ]) {
    assert.equal(
      otpVerifyKey(request(identifier, 'LOGIN', '/otp/verify')),
      invalidKey,
    );
    assert.equal(otpSendKey(request(identifier)).length < 100, true);
  }
});

test('OTP send keys keep purposes separate and use the request IP', () => {
  assert.notEqual(
    otpSendKey(request('user@example.com', 'LOGIN')),
    otpSendKey(request('user@example.com', 'RESET_PASSWORD')),
  );
  assert.notEqual(
    otpVerifyKey(
      request('user@example.com', 'LOGIN', '/otp/verify', '127.0.0.1'),
    ),
    otpVerifyKey(
      request('user@example.com', 'LOGIN', '/otp/verify', '127.0.0.2'),
    ),
  );
});
