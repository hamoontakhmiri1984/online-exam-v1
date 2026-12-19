import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hashPassword,
  isPasswordValid,
  isPasswordWithinBcryptLimit,
  MAX_BCRYPT_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  passwordCharacterLength,
} from '../src/lib/password';
import {
  changePasswordSchema,
  registerSchema,
  resetPasswordSchema,
} from '../src/validation/authSchemas';

const validPassword = 'SecurePass123';

test('new password policy requires ten Unicode characters and letter plus digit', () => {
  assert.equal(MIN_PASSWORD_LENGTH, 10);
  assert.equal(passwordCharacterLength(validPassword), 13);
  assert.equal(isPasswordValid(validPassword), true);
  assert.equal(isPasswordValid('Short1'), false);
  assert.equal(isPasswordValid('LongPasswordOnly'), false);
});

test('bcrypt limit is measured in UTF-8 bytes rather than JavaScript characters', () => {
  const exactly72Bytes = `A1${'ا'.repeat(22)}${'b'.repeat(26)}`;
  const over72Bytes = `${exactly72Bytes}c`;

  assert.equal(
    Buffer.byteLength(exactly72Bytes, 'utf8'),
    MAX_BCRYPT_PASSWORD_BYTES,
  );
  assert.equal(isPasswordWithinBcryptLimit(exactly72Bytes), true);
  assert.equal(isPasswordValid(exactly72Bytes), true);

  assert.equal(
    Buffer.byteLength(over72Bytes, 'utf8'),
    MAX_BCRYPT_PASSWORD_BYTES + 1,
  );
  assert.equal(isPasswordWithinBcryptLimit(over72Bytes), false);
  assert.equal(isPasswordValid(over72Bytes), false);
});

test('hashPassword refuses input bcrypt would silently truncate', async () => {
  const over72Bytes = `A1${'ا'.repeat(22)}${'b'.repeat(27)}`;
  await assert.rejects(hashPassword(over72Bytes), RangeError);
});

test('register, reset and change-password schemas share the same new-password policy', () => {
  const resetBase = { resetTicket: 'valid-reset-ticket' };

  assert.equal(
    resetPasswordSchema.safeParse({
      ...resetBase,
      newPassword: validPassword,
    }).success,
    true,
  );
  assert.equal(
    changePasswordSchema.safeParse({ newPassword: validPassword }).success,
    true,
  );
  assert.equal(
    registerSchema.safeParse({
      identifier: 'student@example.com',
      role: 'Student',
      password: validPassword,
      // Registration now requires explicit legal acceptance; keep this test
      // focused on password-policy parity by supplying valid consent.
      legalConsent: true,
    }).success,
    true,
  );

  const tooShort = resetPasswordSchema.safeParse({
    ...resetBase,
    newPassword: 'Short1',
  });
  assert.equal(tooShort.success, false);

  const tooManyBytes = resetPasswordSchema.safeParse({
    ...resetBase,
    newPassword: `A1${'ا'.repeat(22)}${'b'.repeat(27)}`,
  });
  assert.equal(tooManyBytes.success, false);
  if (!tooManyBytes.success) {
    assert.ok(
      tooManyBytes.error.issues.some((issue) =>
        issue.message.includes('۷۲ بایت'),
      ),
    );
  }
});
