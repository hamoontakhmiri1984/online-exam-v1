import test from 'node:test';
import assert from 'node:assert/strict';
import {
  googleAuthSchema,
  registerSchema,
} from '../src/validation/authSchemas';

const phoneRegistration = {
  identifier: '09123456789',
  role: 'Student' as const,
};

test('phone registration requires explicit legal consent', () => {
  assert.equal(registerSchema.safeParse(phoneRegistration).success, false);
  assert.equal(
    registerSchema.safeParse({
      ...phoneRegistration,
      legalConsent: false,
    }).success,
    false,
  );
  assert.equal(
    registerSchema.safeParse({
      ...phoneRegistration,
      legalConsent: true,
    }).success,
    true,
  );
});

test('email registration validates legal consent together with password policy', () => {
  const valid = {
    identifier: 'student@example.test',
    role: 'Student' as const,
    password: 'StrongPass123!',
    legalConsent: true,
  };
  assert.equal(registerSchema.safeParse(valid).success, true);
  assert.equal(
    registerSchema.safeParse({ ...valid, legalConsent: false }).success,
    false,
  );
});

test('Google account creation requires consent but ordinary Google login does not', () => {
  const idToken = 'valid-google-id-token';
  assert.equal(googleAuthSchema.safeParse({ idToken }).success, true);
  assert.equal(
    googleAuthSchema.safeParse({
      idToken,
      registration: { role: 'Student' },
    }).success,
    false,
  );
  assert.equal(
    googleAuthSchema.safeParse({
      idToken,
      registration: { role: 'Student', legalConsent: false },
    }).success,
    false,
  );
  assert.equal(
    googleAuthSchema.safeParse({
      idToken,
      registration: { role: 'Student', legalConsent: true },
    }).success,
    true,
  );
});
