import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';

import { paymentCallbackLimiter } from '../src/middleware/rateLimiters';
import { rateLimitRedis } from '../src/lib/rateLimitRedis';
import { waitForRedis } from '../src/lib/redisConnection';
import { unavailable } from './helpers/serviceGuard';

let ready = false;
let server: Server | undefined;
let base = '';

before(async () => {
  try {
    await waitForRedis(rateLimitRedis, 3_000);
    ready = true;
  } catch {
    return;
  }

  const app = express();
  // Trust only the local test proxy; the supplied client IP is used as the key.
  app.set('trust proxy', 1);
  app.get(
    '/subscriptions/callback',
    paymentCallbackLimiter,
    (_req, res) => res.redirect('/plans?payment=pending'),
  );

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', resolve));
  base =
    'http://127.0.0.1:' + (server.address() as { port: number }).port;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => {
      server!.close(() => resolve());
      server!.closeAllConnections();
    });
  }
});

function uniqueClientIp() {
  // Randomize the first 56 bits to avoid collisions after IPv6 subnet masking.
  const segments = Array.from({ length: 7 }, () =>
    randomBytes(2).readUInt16BE(0).toString(16),
  );
  return ['2001', ...segments].join(':');
}

test(
  'public payment callback is bounded before any provider verification handler runs',
  async (t) => {
    if (!ready) return unavailable(t, 'Redis unavailable');

    const ip = uniqueClientIp();
    const url = base + '/subscriptions/callback';

    for (let attempt = 1; attempt <= 30; attempt++) {
      const response = await fetch(url, {
        headers: { 'X-Forwarded-For': ip },
        redirect: 'manual',
      });
      assert.equal(
        response.status,
        302,
        'callback attempts within the budget pass',
      );
      assert.match(response.headers.get('location') ?? '', /payment=pending/);
    }

    const limited = await fetch(url, {
      headers: { 'X-Forwarded-For': ip },
      redirect: 'manual',
    });
    assert.equal(limited.status, 429);
    const body = await limited.json();
    assert.equal(body.code, 'TOO_MANY_REQUESTS');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  },
);
