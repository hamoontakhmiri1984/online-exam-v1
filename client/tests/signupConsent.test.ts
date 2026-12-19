import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGAL_CONSENT_ERROR,
  validateLegalConsent,
} from '../src/components/SignupForm/signup.validation';

test('signup cannot proceed without accepting both legal documents', () => {
  assert.equal(validateLegalConsent(false), LEGAL_CONSENT_ERROR);
});

test('accepted legal documents clear signup consent validation', () => {
  assert.equal(validateLegalConsent(true), null);
});
