import {
  detectIdentifierType,
  validateIdentifier,
} from '../../utils/identifier';

import { isPasswordWithinByteLimit, isPasswordPolicyValid } from '../../utils/passwordPolicy';

export const LEGAL_CONSENT_ERROR =
  'برای ادامه، پذیرش شرایط استفاده و سیاست حریم خصوصی الزامی است';

export function validateLegalConsent(accepted: boolean): string | null {
  return accepted ? null : LEGAL_CONSENT_ERROR;
}

export type IdentityField = 'identifier' | 'password' | 'confirmPassword';

export type IdentityValues = Record<IdentityField, string>;

export type IdentityErrors = Partial<Record<IdentityField, string>>;

export const IDENTITY_FIELD_ORDER: IdentityField[] = [
  'identifier',
  'password',
  'confirmPassword',
];

export function identityFieldsFor(identifier: string): IdentityField[] {
  return detectIdentifierType(identifier) === 'EMAIL'
    ? IDENTITY_FIELD_ORDER
    : ['identifier'];
}

export function validateIdentityField(
  field: IdentityField,
  values: IdentityValues
): string | null {
  switch (field) {
    case 'identifier':
      return validateIdentifier(values.identifier);

    case 'password':
      if (!values.password) {
        return 'رمز عبور را وارد کنید';
      }

      if (!isPasswordWithinByteLimit(values.password)) return 'رمز نباید بیشتر از ۷۲ بایت در UTF-8 باشد';
      return isPasswordPolicyValid(values.password)
        ? null
        : 'رمز عبور شرایط لازم را ندارد';

    case 'confirmPassword':
      if (!values.confirmPassword) {
        return 'تکرار رمز عبور را وارد کنید';
      }

      return values.confirmPassword === values.password
        ? null
        : 'با رمز عبور بالا یکسان نیست';
  }
}

export function validateIdentity(values: IdentityValues): IdentityErrors {
  const errors: IdentityErrors = {};

  for (const field of identityFieldsFor(values.identifier)) {
    const message = validateIdentityField(field, values);

    if (message) {
      errors[field] = message;
    }
  }

  return errors;
}
