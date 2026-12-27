import test from 'node:test';
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { Options, Store } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import express from 'express';

import {
  createUploadRateLimiter,
  UPLOAD_RATE_LIMITS,
  UPLOAD_RATE_LIMIT_WINDOW_MS,
} from '../src/middleware/uploadRateLimiters';

class MemoryStore implements Store {
  readonly localKeys = true;
  private windowMs = 0;
  private readonly counters = new Map<
    string,
    { totalHits: number; resetTime: Date }
  >();

  init(options: Options) {
    this.windowMs = options.windowMs;
  }

  async increment(key: string) {
    const now = Date.now();
    let counter = this.counters.get(key);
    if (!counter || counter.resetTime.getTime() <= now) {
      counter = {
        totalHits: 0,
        resetTime: new Date(now + this.windowMs),
      };
      this.counters.set(key, counter);
    }
    counter.totalHits += 1;
    return {
      totalHits: counter.totalHits,
      resetTime: counter.resetTime,
    };
  }

  async decrement(key: string) {
    const counter = this.counters.get(key);
    if (counter) counter.totalHits = Math.max(0, counter.totalHits - 1);
  }

  async resetKey(key: string) {
    this.counters.delete(key);
  }
}

async function startServer(
  t: TestContext,
  limiter: RequestHandler,
): Promise<(userId: string, ip: string) => Promise<Response>> {
  const app = express();
  app.set('trust proxy', true);
  app.use((req, _res, next) => {
    const userId = req.header('x-test-user');
    if (userId) Object.assign(req, { user: { sub: userId } });
    next();
  });
  app.post('/', limiter, (_req, res) => {
    res.status(201).json({ ok: true });
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(
    () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  );
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  return (userId, ip) =>
    fetch(`http://127.0.0.1:${address.port}/`, {
      method: 'POST',
      headers: {
        'x-test-user': userId,
        'x-forwarded-for': ip,
      },
    });
}

test('hourly upload quotas are per account, not per source IP', async (t) => {
  assert.equal(UPLOAD_RATE_LIMIT_WINDOW_MS, 60 * 60 * 1000);
  assert.equal(UPLOAD_RATE_LIMITS.video, 10);
  assert.equal(UPLOAD_RATE_LIMITS.attachment, 40);

  const request = await startServer(
    t,
    createUploadRateLimiter(new MemoryStore(), 'video'),
  );

  for (let count = 0; count < UPLOAD_RATE_LIMITS.video; count += 1) {
    const response = await request('instructor-1', `192.0.2.${count + 1}`);
    assert.equal(response.status, 201);
  }

  const limited = await request('instructor-1', '198.51.100.22');
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), {
    code: 'TOO_MANY_REQUESTS',
    error:
      'سقف آپلود ویدیو برای این حساب در یک ساعت گذشته تکمیل شده است. کمی بعد دوباره تلاش کنید.',
  });

  // A different instructor remains independent, even when requests share infrastructure.
  assert.equal((await request('instructor-2', '192.0.2.1')).status, 201);
});

test('PDF attachment quota is separate and allows forty uploads per account per hour', async (t) => {
  const request = await startServer(
    t,
    createUploadRateLimiter(new MemoryStore(), 'attachment'),
  );

  for (let count = 0; count < UPLOAD_RATE_LIMITS.attachment; count += 1) {
    const response = await request('instructor-1', '192.0.2.10');
    assert.equal(response.status, 201);
  }

  const limited = await request('instructor-1', '192.0.2.10');
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), {
    code: 'TOO_MANY_REQUESTS',
    error:
      'سقف آپلود فایل‌های PDF برای این حساب در یک ساعت گذشته تکمیل شده است. کمی بعد دوباره تلاش کنید.',
  });
});
