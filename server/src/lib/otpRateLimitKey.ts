import type { Request } from 'express';
import { detectIdentifierType, normalizeIdentifier } from './identifier';

const MAX_IDENTIFIER_LENGTH = 254;

function normalizedIdentifier(req: Request): string {
  const raw = req.body?.identifier;
  if (typeof raw !== 'string' || raw.length > MAX_IDENTIFIER_LENGTH) {
    return 'invalid';
  }

  const value = raw.trim();
  if (value.length < 3 || value.length > MAX_IDENTIFIER_LENGTH) {
    return 'invalid';
  }

  const type = detectIdentifierType(value);
  return type ? normalizeIdentifier(value, type) : 'invalid';
}

// Separate user journeys; different spellings of the same phone/email share a bucket.
export function otpSendKey(req: Request): string {
  const identifier = normalizedIdentifier(req);
  const purpose = /^\/register\/?$/i.test(req.path)
    ? 'REGISTER'
    : ['REGISTER', 'LOGIN', 'RESET_PASSWORD'].includes(req.body?.purpose)
      ? req.body.purpose
      : 'invalid';
  return JSON.stringify([req.ip ?? 'unknown', identifier, purpose]);
}

// Keep verification attempts bounded without allowing raw request values into Redis keys.
export function otpVerifyKey(req: Request): string {
  return JSON.stringify([req.ip ?? 'unknown', normalizedIdentifier(req)]);
}
