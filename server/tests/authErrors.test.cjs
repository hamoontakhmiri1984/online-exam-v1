const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  ts = require('typescript');
const express = require('express');
const { Prisma } = require('@prisma/client');
const { z } = require('zod');
function setup(doubles = {}) {
  const root = path.resolve(__dirname, '../src'),
    cache = new Map(),
    logs = [],
    counters = new Map();
  const redis = {
    isReady: true,
    async sendCommand(args) {
      const key = args[3];
      if (args[1].includes("'DECR'")) {
        const row = counters.get(key);
        if (row) row.count = Math.max(0, row.count - 1);
        return row?.count || 0;
      }
      let row = counters.get(key);
      if (!row || row.until <= Date.now()) {
        row = { count: 0, until: Date.now() + Number(args[4]) };
        counters.set(key, row);
      }
      return [++row.count, row.until - Date.now()];
    },
  };
  function load(file) {
    const full = path.resolve(root, file);
    const key = path.relative(root, full);
    if (key in doubles) return doubles[key];
    if (cache.has(full)) return cache.get(full).exports;
    const module = { exports: {} };
    cache.set(full, module);
    const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;
    vm.runInNewContext(
      code,
      {
        module,
        exports: module.exports,
        console: {
          ...console,
          error: (...args) => logs.push(args),
          info: (...args) => logs.push(args),
        },
        Date,
        Error,
        setTimeout,
        clearTimeout,
        require: (name) =>
          name === '../lib/rateLimitRedis'
            ? { rateLimitRedis: redis }
            : name.startsWith('.')
              ? load(
                  path.relative(
                    root,
                    path.resolve(path.dirname(full), name + '.ts'),
                  ),
                )
              : require(name),
      },
      { filename: full },
    );
    return module.exports;
  }
  return { load, logs, redis };
}
async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(
    () =>
      new Promise((r) => {
        server.close(r);
        server.closeAllConnections();
      }),
  );
  return async (url, body) =>
    fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
}
test('HTTP errors: database outage, Prisma validation and unknown failures never expose internals', async (t) => {
  const { load, logs } = setup();
  const { errorHandler } = load('middleware/errorHandler.ts');
  const app = express();
  const errors = [
    new Prisma.PrismaClientInitializationError(
      'localhost:5432 /secret/server.ts SELECT passwordHash',
      '5.22',
      'P1001',
    ),
    new Prisma.PrismaClientKnownRequestError('SQL /private/file', {
      code: 'P1001',
      clientVersion: '5.22',
    }),
    new Prisma.PrismaClientValidationError(
      'Invalid prisma.user.findFirst() /secret',
      { clientVersion: '5.22' },
    ),
    new Error('secret stack /workspaces/private'),
  ];
  app.post('/:index', (req, _res, next) =>
    next(errors[Number(req.params.index)]),
  );
  app.use(errorHandler);
  const request = await listen(t, app);
  for (let i = 0; i < errors.length; i++) {
    const response = await request('/' + i);
    assert.equal(response.status, i < 2 ? 503 : 500);
    const body = await response.json();
    assert.equal(
      body.code,
      [
        'DATABASE_UNAVAILABLE',
        'DATABASE_UNAVAILABLE',
        'INTERNAL_SERVER_ERROR',
        'INTERNAL_SERVER_ERROR',
      ][i],
    );
    assert.match(body.error, /[\u0600-\u06ff]/);
    assert.doesNotMatch(
      JSON.stringify(body),
      /localhost|secret|prisma|workspaces|SELECT|stack/,
    );
  }
  assert.equal(logs.length, 4);
});
test('HTTP errors: conflict and operational flags preserved; English validation becomes Persian', async (t) => {
  const { load } = setup();
  const { errorHandler } = load('middleware/errorHandler.ts');
  const { AppError } = load('lib/errors.ts');
  const app = express();
  const invalid = z
    .object({ email: z.string().email() })
    .safeParse({ email: 'invalid' }).error;
  const errors = [
    new AppError(400, 'کد امنیتی لازم است', { captchaRequired: true }),
    new AppError(403, 'محدودیت پلن', { reason: 'limit_reached' }),
    new Prisma.PrismaClientKnownRequestError('private details', {
      code: 'P2002',
      clientVersion: '5.22',
    }),
    invalid,
  ];
  app.post('/:index', (req, _res, next) =>
    next(errors[Number(req.params.index)]),
  );
  app.use(errorHandler);
  const request = await listen(t, app);
  const captchaBody = await (await request('/0')).json();
  assert.equal(captchaBody.captchaRequired, true);
  assert.equal(captchaBody.code, 'BAD_REQUEST');
  const forbiddenBody = await (await request('/1')).json();
  assert.equal(forbiddenBody.reason, 'limit_reached');
  assert.equal(forbiddenBody.code, 'FORBIDDEN');
  const conflictResponse = await request('/2');
  assert.equal(conflictResponse.status, 409);
  assert.equal((await conflictResponse.json()).code, 'DUPLICATE_RESOURCE');
  const body = await (await request('/3')).json();
  assert.equal(body.code, 'INVALID_INPUT');
  assert.match(body.error, /[\u0600-\u06ff]/);
  assert.doesNotMatch(body.error, /Invalid|email/);
});
test('OTP cooldown: reset does not block signup/login; normalized identifiers and fixed register purpose prevent bypass', async (t) => {
  const { load } = setup();
  const { otpSendLimiter } = load('middleware/rateLimiters.ts');
  const app = express();
  app.use(express.json());
  app.post(['/otp/request', '/register'], otpSendLimiter, (_req, res) =>
    res.json({ ok: true }),
  );
  const request = await listen(t, app);
  const identifier = '09123456789';
  assert.equal(
    (await request('/otp/request', { identifier, purpose: 'RESET_PASSWORD' }))
      .status,
    200,
  );
  assert.equal(
    (await request('/register', { identifier, purpose: 'LOGIN' })).status,
    200,
  );
  assert.equal(
    (await request('/otp/request', { identifier, purpose: 'LOGIN' })).status,
    200,
  );
  for (const spelling of [identifier, '+989123456789', '۰۹۱۲۳۴۵۶۷۸۹']) {
    const response = await request('/otp/request', {
      identifier: spelling,
      purpose: 'RESET_PASSWORD',
    });
    assert.equal(response.status, 429);
    const body = await response.json();
    assert.ok(body.retryAfterSeconds > 0);
    assert.ok(response.headers.get('Retry-After'));
    assert.ok(!body.error.includes('کد قبلی'));
  }
  assert.equal(
    (await request('/register/', { identifier, purpose: 'RESET_PASSWORD' }))
      .status,
    429,
  );
});
test('login OTP allows five sends in a window before returning a retry timer', async (t) => {
  const { load } = setup();
  const { otpSendLimiter } = load('middleware/rateLimiters.ts');
  const app = express();
  app.use(express.json());
  app.post('/otp/request', otpSendLimiter, (_req, res) =>
    res.json({ ok: true }),
  );
  const request = await listen(t, app);
  const body = { identifier: '09123456789', purpose: 'LOGIN' };
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    assert.equal(
      (await request('/otp/request', body)).status,
      200,
      `attempt ${attempt}`,
    );
  }
  const response = await request('/otp/request', {
    ...body,
    identifier: '+989123456789',
  });
  assert.equal(response.status, 429);
  const { retryAfterSeconds } = await response.json();
  assert.equal(retryAfterSeconds, Number(response.headers.get('Retry-After')));
  assert.ok(retryAfterSeconds > 0 && retryAfterSeconds <= 90);
});
test('OTP cooldown: captcha/database failures can retry, successful requests remain limited', async (t) => {
  const { load } = setup();
  const { otpSendLimiter } = load('middleware/rateLimiters.ts');
  const { errorHandler } = load('middleware/errorHandler.ts');
  const { AppError } = load('lib/errors.ts');
  const app = express();
  app.use(express.json());
  app.post('/otp/request', otpSendLimiter, (req, res, next) => {
    if (req.body.failure === 'captcha')
      return next(
        new AppError(400, 'کد امنیتی لازم است', { captchaRequired: true }),
      );
    if (req.body.failure === 'database')
      return next(
        new Prisma.PrismaClientInitializationError('private', '5.22', 'P1001'),
      );
    res.json({ ok: true });
  });
  app.use(errorHandler);
  const request = await listen(t, app);
  const body = { identifier: 'test@example.com', purpose: 'RESET_PASSWORD' };
  assert.equal(
    (await request('/otp/request', { ...body, failure: 'captcha' })).status,
    400,
  );
  assert.equal(
    (await request('/otp/request', { ...body, failure: 'database' })).status,
    503,
  );
  assert.equal((await request('/otp/request', body)).status, 200);
  assert.equal((await request('/otp/request', body)).status, 429);
});
test('OTP diagnosis: unknown account has no code, login/reset for an existing account both deliver; public response stays generic', async () => {
  let exists = false,
    created = 0,
    sent = 0;
  const env = { NODE_ENV: 'development' };
  const { load, logs } = setup({
    'config/env.ts': { env },
    'lib/prisma.ts': {
      prisma: {
        user: { findFirst: async () => (exists ? { id: 'test-user' } : null) },
      },
    },
    'lib/otp.ts': {
      createOtp: async () => {
        created++;
        return { code: 'test-code' };
      },
      simulateOtpCreationCost: async () => {},
    },
    'lib/otpAbuseGuard.ts': {
      assertOtpSendAllowed: async () => {},
      rememberLoginOtpChallenge: async () => {},
    },
    'services/otpSender.ts': {
      sendOtp: async () => {
        sent++;
      },
    },
    'lib/authTokens.ts': {},
    'realtime/socket.ts': {},
  });
  const { requestOtp } = load('routes/auth/otp/otp.service.ts');
  const missing = await requestOtp(
    { identifier: '09123456789', purpose: 'RESET_PASSWORD' },
    'test-ip',
  );
  assert.equal(created, 0);
  assert.equal(sent, 0);
  assert.match(logs[0][0], /account_not_found/);
  exists = true;
  const found = await requestOtp(
    { identifier: '09123456789', purpose: 'RESET_PASSWORD' },
    'test-ip',
  );
  await requestOtp({ identifier: '09123456789', purpose: 'LOGIN' }, 'test-ip');
  assert.equal(created, 2);
  assert.equal(sent, 2);
  assert.equal(missing.message, found.message);
  assert.match(logs[1][0], /RESET_PASSWORD: code_created/);
  assert.match(logs[2][0], /LOGIN: code_created/);
  const count = logs.length;
  env.NODE_ENV = 'production';
  exists = false;
  await requestOtp(
    { identifier: '09123456789', purpose: 'RESET_PASSWORD' },
    'test-ip',
  );
  assert.equal(logs.length, count);
});

test('HTTP auth entry: normalized identifiers select signup, SMS or password without exposing a profile', async (t) => {
  let user = null;
  const queries = [];
  const { load } = setup({
    'lib/prisma.ts': {
      prisma: {
        user: {
          findFirst: async (query) => {
            queries.push(query);
            return user;
          },
        },
      },
    },
  });
  const app = express();
  app.use(express.json());
  app.use('/auth', load('routes/auth/entry/entry.routes.ts').default);
  app.use(load('middleware/errorHandler.ts').errorHandler);
  const request = await listen(t, app);
  for (const invalid of ['', 'invalid', 'x'.repeat(255), 123, null]) {
    assert.equal(
      (await request('/auth/entry', { identifier: invalid })).status,
      400,
    );
  }
  assert.equal(queries.length, 0);
  let response = await request('/auth/entry', {
    identifier: ' New@Example.com ',
  });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    identifier: 'new@example.com',
    next: 'signup',
  });
  user = {
    id: 'private-id',
    emailVerifiedAt: new Date(),
    phoneVerifiedAt: new Date(),
    role: 'SuperAdmin',
  };
  response = await request('/auth/entry', { identifier: '+۹۸۹۱۲۳۴۵۶۷۸۹' });
  assert.deepEqual(await response.json(), {
    identifier: '09123456789',
    next: 'otp',
  });
  assert.equal(queries.at(-1).where.phone, '09123456789');
  response = await request('/auth/entry', { identifier: ' USER@Example.com ' });
  assert.deepEqual(await response.json(), {
    identifier: 'user@example.com',
    next: 'password',
  });
  user = { id: 'unfinished', emailVerifiedAt: null, phoneVerifiedAt: null };
  assert.equal(
    (
      await (
        await request('/auth/entry', { identifier: 'user@example.com' })
      ).json()
    ).next,
    'signup',
  );
});

test('HTTP auth entry: database failure is an error, never a signup decision', async (t) => {
  const { load } = setup({
    'lib/prisma.ts': {
      prisma: {
        user: {
          findFirst: async () => {
            throw new Prisma.PrismaClientInitializationError(
              'private database',
              '5.22',
              'P1001',
            );
          },
        },
      },
    },
  });
  const app = express();
  app.use(express.json());
  app.use('/auth', load('routes/auth/entry/entry.routes.ts').default);
  app.use(load('middleware/errorHandler.ts').errorHandler);
  const request = await listen(t, app);
  const response = await request('/auth/entry', {
    identifier: 'user@example.com',
  });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.next, undefined);
  assert.doesNotMatch(body.error, /private/);
});

test('HTTP auth entry: successful lookups count toward the limit and unavailable Redis fails closed', async (t) => {
  const { load, redis } = setup();
  const app = express();
  app.use(express.json());
  app.post(
    '/entry',
    load('middleware/rateLimiters.ts').authEntryLimiter,
    (_req, res) => res.json({ next: 'signup' }),
  );
  app.use(load('middleware/errorHandler.ts').errorHandler);
  const request = await listen(t, app);
  for (let i = 0; i < 20; i++)
    assert.equal((await request('/entry')).status, 200);
  const limited = await request('/entry');
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, 'TOO_MANY_REQUESTS');
  redis.isReady = false;
  assert.equal((await request('/entry')).status, 503);
});

test('HTTP parser errors return stable 400 and 413 codes without exposing parser internals', async (t) => {
  const { load } = setup();
  const { errorHandler } = load('middleware/errorHandler.ts');
  const oversizedJson = Object.assign(new Error('body too large /private'), {
    type: 'entity.too.large',
    status: 413,
  });
  const invalidJson = Object.assign(
    new SyntaxError('unexpected token /private'),
    {
      type: 'entity.parse.failed',
      status: 400,
    },
  );
  const oversizedFile = Object.assign(new Error('file too large /private'), {
    code: 'LIMIT_FILE_SIZE',
  });
  const tooManyFiles = Object.assign(new Error('too many files /private'), {
    code: 'LIMIT_FILE_COUNT',
  });
  const errors = [oversizedJson, invalidJson, oversizedFile, tooManyFiles];
  const app = express();
  app.post('/:index', (req, _res, next) => {
    const error = errors[Number(req.params.index)];
    next(error);
  });
  app.use(errorHandler);
  const request = await listen(t, app);
  const expected = [
    [413, 'PAYLOAD_TOO_LARGE'],
    [400, 'INVALID_JSON'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [400, 'UPLOAD_LIMIT_EXCEEDED'],
  ];

  for (let index = 0; index < expected.length; index += 1) {
    const response = await request('/' + index);
    assert.equal(response.status, expected[index][0]);
    const body = await response.json();
    assert.equal(body.code, expected[index][1]);
    assert.match(body.error, /[\u0600-\u06ff]/);
    assert.doesNotMatch(
      JSON.stringify(body),
      /private|unexpected token|body too large/,
    );
  }
});

test('HTTP upload errors use consistent 413 and upload-limit response codes', async (t) => {
  const { load } = setup();
  const { payloadTooLarge, uploadLimitExceeded } = load('lib/errors.ts');
  const { errorHandler } = load('middleware/errorHandler.ts');
  const errors = [
    payloadTooLarge('حجم ویدیو بیش از حد مجاز است'),
    uploadLimitExceeded('آپلود تصویر با خطا مواجه شد'),
  ];
  const app = express();
  app.post('/:index', (req, _res, next) => {
    next(errors[Number(req.params.index)]);
  });
  app.use(errorHandler);
  const request = await listen(t, app);
  const expected = [
    [413, 'PAYLOAD_TOO_LARGE'],
    [400, 'UPLOAD_LIMIT_EXCEEDED'],
  ];

  for (let index = 0; index < expected.length; index += 1) {
    const response = await request('/' + index);
    assert.equal(response.status, expected[index][0]);
    const body = await response.json();
    assert.equal(body.code, expected[index][1]);
    assert.ok(/[\u0600-\u06ff]/.test(body.error));
  }
});

test('HTTP auth guards return stable unauthorized and forbidden codes', async (t) => {
  const { load } = setup({
    'lib/jwt.ts': { verifyAccessToken: () => ({}) },
    'lib/session.ts': { isSessionValid: async () => true },
    'lib/userAuthCache.ts': { getUserAuthSnapshot: async () => null },
    'lib/prisma.ts': { prisma: {} },
    'lib/accountAccess.ts': { instructorApprovalBlockMessage: () => null },
  });
  const { requireAuth, requireRole } = load('middleware/requireAuth.ts');
  const app = express();
  app.post('/auth', requireAuth, (_req, res) => res.status(204).end());
  app.post('/role', requireRole('Instructor'), (_req, res) =>
    res.status(204).end(),
  );
  const request = await listen(t, app);

  const unauthorized = await request('/auth');
  assert.equal(unauthorized.status, 401);
  assert.equal((await unauthorized.json()).code, 'UNAUTHORIZED');

  const forbidden = await request('/role');
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).code, 'FORBIDDEN');
});
##[group]Run npm run lint -w server && npm run format:check -w server
[36;1mnpm run lint -w server && npm run format:check -w server[0m
shell: /usr/bin/bash -e {0}
env:
  NODE_ENV: test
  REQUIRE_SERVICES: 1
  DATABASE_URL: ***localhost:5432/examdb?connection_limit=5&pool_timeout=10
  REDIS_URL: redis://localhost:6379
  JWT_ACCESS_SECRET: ci-only-dummy-access-secret-not-real-1234567890
  JWT_REFRESH_SECRET: ci-only-dummy-refresh-secret-not-real-1234567890
  JWT_RESET_SECRET: ci-only-dummy-reset-secret-not-real-1234567890
  GOOGLE_CLIENT_ID: ci-placeholder-google-client-id
