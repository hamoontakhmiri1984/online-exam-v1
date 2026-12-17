import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';

import { prisma } from '../src/lib/prisma';
import { redis } from '../src/lib/redis';
import { rateLimitRedis } from '../src/lib/rateLimitRedis';
import { waitForRedis } from '../src/lib/redisConnection';
import { hashPassword, verifyPassword } from '../src/lib/password';
import { issueTokenPair } from '../src/lib/authTokens';
import {
  createSession,
  isSessionValid,
  revokeSession,
  rotateSessionWithGrace,
} from '../src/lib/session';
import profileRoutes from '../src/routes/auth/profile.routes';
import { errorHandler } from '../src/middleware/errorHandler';
import { unavailable } from './helpers/serviceGuard';

let ready = false;
let server: Server | undefined;
let base = '';
let userId: string | undefined;

before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    await Promise.all([waitForRedis(redis), waitForRedis(rateLimitRedis)]);
    ready = true;
  } catch {
    return;
  }

  const app = express();
  app.use(express.json());
  app.use('/auth', profileRoutes);
  app.use(errorHandler);

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', resolve));
  base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => {
      server!.close(() => resolve());
      server!.closeAllConnections();
    });
  }

  if (userId) {
    await revokeSession(userId).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: userId } });
  }

  await prisma.$disconnect();
  if (redis.isOpen) redis.destroy();
  if (rateLimitRedis.isOpen) rateLimitRedis.destroy();
});

test(
  'HTTP password change preserves the current rotated session and revokes other devices',
  async (t) => {
    if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');

    const currentPassword = 'Current-password-Before-Change-123!';
    const newPassword = 'New-password-After-Change-456!';
    const user = await prisma.user.create({
      data: {
        email: 'password-change-' + randomUUID() + '@example.test',
        role: 'Student',
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(currentPassword),
      },
    });
    userId = user.id;

    const currentTokens = await issueTokenPair(user.id, 'Student');
    const currentRotatedSessionId = await rotateSessionWithGrace(
      user.id,
      currentTokens.sid,
    );
    assert.ok(currentRotatedSessionId);

    const otherDeviceSessionId = await createSession(user.id);
    assert.equal(await isSessionValid(user.id, otherDeviceSessionId), true);

    const response = await fetch(base + '/auth/me/password', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + currentTokens.accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const body: unknown = await response.json();

    assert.equal(response.status, 200, JSON.stringify(body));
    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    assert.ok(await verifyPassword(newPassword, updated.passwordHash!));
    assert.equal(
      await verifyPassword(currentPassword, updated.passwordHash!),
      false,
    );

    // The current access-token SID and its rotated refresh SID remain valid.
    assert.equal(await isSessionValid(user.id, currentTokens.sid), true);
    assert.equal(await isSessionValid(user.id, currentRotatedSessionId), true);
    assert.equal(
      await rotateSessionWithGrace(user.id, currentTokens.sid),
      currentRotatedSessionId,
    );

    // Other device sessions cannot authenticate or refresh after the change.
    assert.equal(await isSessionValid(user.id, otherDeviceSessionId), false);
    assert.equal(
      await rotateSessionWithGrace(user.id, otherDeviceSessionId),
      null,
    );
  },
);
