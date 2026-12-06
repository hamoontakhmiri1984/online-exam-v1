import crypto from 'crypto';
import type { Response } from 'express';
import jwt from 'jsonwebtoken';

import { env } from '../config/env';
import { signAccessToken, signRefreshToken } from './jwt';

import { createSession, rotateSessionWithGrace } from './session';

import { durationToSeconds } from './duration';
import { redis } from './redis';

import type { Role } from './jwt';

const REFRESH_COOKIE_NAME = 'refreshToken';

const REFRESH_MAX_AGE_MS = durationToSeconds(env.JWT_REFRESH_EXPIRES_IN) * 1000;

const RESET_TICKET_TTL_SECONDS = 10 * 60;
// Use a reset-only signing key in production; derive a domain-separated key for local/test.
const RESET_TICKET_SECRET =
  env.JWT_RESET_SECRET ||
  crypto
    .createHmac('sha256', env.JWT_REFRESH_SECRET)
    .update('online-exam/reset-ticket/v1')
    .digest('hex');

interface ResetTicketPayload {
  sub: string;
  purpose: 'RESET_PASSWORD';
  jti: string;
}

const resetTicketKey = (jti: string) => `reset-ticket:${jti}`;

export function setRefreshCookie(
  res: Response,
  token: string,
  persistent = true,
) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/auth',
    ...(persistent ? { maxAge: REFRESH_MAX_AGE_MS } : {}),
  });
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    path: '/auth',
  });
}

export function getRefreshCookieName() {
  return REFRESH_COOKIE_NAME;
}

export async function issueTokenPair(
  userId: string,
  role: Role,
  rememberMe = true,
) {
  const sid = await createSession(userId);

  const accessToken = signAccessToken({
    sub: userId,
    role,
    sid,
  });

  const refreshToken = signRefreshToken({
    sub: userId,
    sid,
    rememberMe,
  });

  return {
    accessToken,
    refreshToken,
    sid,
    rememberMe,
  };
}

// Concurrent refreshes of the same old SID resolve to the same replacement SID.
export async function issueRefreshedTokenPair(
  userId: string,
  role: Role,
  currentSid: string,
  rememberMe: boolean,
) {
  const sid = await rotateSessionWithGrace(userId, currentSid);
  if (sid === null) return null;

  const accessToken = signAccessToken({
    sub: userId,
    role,
    sid,
  });

  const refreshToken = signRefreshToken({
    sub: userId,
    sid,
    rememberMe,
  });

  return {
    accessToken,
    refreshToken,
    sid,
  };
}

export async function signResetTicket(userId: string): Promise<string> {
  const jti = crypto.randomUUID();

  const payload: ResetTicketPayload = {
    sub: userId,
    purpose: 'RESET_PASSWORD',
    jti,
  };

  await redis.set(resetTicketKey(jti), userId, {
    EX: RESET_TICKET_TTL_SECONDS,
  });

  return jwt.sign(payload, RESET_TICKET_SECRET, {
    algorithm: 'HS256',
    expiresIn: RESET_TICKET_TTL_SECONDS,
  });
}

export class InvalidResetTicketError extends Error {
  constructor() {
    super('Reset ticket is invalid, expired, or already used');
    this.name = 'InvalidResetTicketError';
  }
}

export async function verifyResetTicket(
  token: string,
): Promise<ResetTicketPayload> {
  let payload: ResetTicketPayload;
  try {
    payload = jwt.verify(token, RESET_TICKET_SECRET, {
      algorithms: ['HS256'],
    }) as ResetTicketPayload;
  } catch {
    throw new InvalidResetTicketError();
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    payload.purpose !== 'RESET_PASSWORD' ||
    typeof payload.sub !== 'string' ||
    typeof payload.jti !== 'string' ||
    payload.jti.length === 0
  ) {
    throw new InvalidResetTicketError();
  }

  // Keep the Redis operation outside the JWT-validation catch: infrastructure
  // failures must propagate as service errors, not masquerade as bad tickets.
  const storedUserId = await redis.getDel(resetTicketKey(payload.jti));

  if (!storedUserId || storedUserId !== payload.sub) {
    throw new InvalidResetTicketError();
  }

  return payload;
}
