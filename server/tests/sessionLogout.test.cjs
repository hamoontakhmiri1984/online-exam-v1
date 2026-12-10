const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const plain = (value) => JSON.parse(JSON.stringify(value));

function load(relative, mocks) {
  const filename = path.join(__dirname, '../src', relative);
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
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
      require(name) {
        if (name in mocks) return mocks[name];
        throw new Error(`Unmocked import: ${name}`);
      },
      console,
      Promise,
      Error,
      URL,
    },
    { filename },
  );

  return module.exports;
}

function loadSessionService({
  accessPayload = { sub: 'user-1', sid: 'access-session' },
  refreshPayload = { sub: 'user-1', sid: 'refresh-session' },
  validSession = async () => true,
  verifyAccessToken = () => accessPayload,
  verifyRefreshToken = () => refreshPayload,
} = {}) {
  const sessionChecks = [];
  const service = load('routes/auth/session.service.ts', {
    '../../lib/logger': { logEvent() {} },
    '../../lib/prisma': { prisma: { user: { findUnique: async () => null } } },
    '../../lib/jwt': { verifyAccessToken, verifyRefreshToken },
    '../../lib/authTokens': { getRefreshCookieName: () => 'refresh' },
    '../../lib/session': {
      isSessionValid: async (userId, sessionId) => {
        sessionChecks.push([userId, sessionId]);
        return validSession(userId, sessionId);
      },
      revokeSession: async () => null,
    },
    '../../lib/accountAccess': { instructorApprovalBlockMessage: () => null },
    '../../lib/errors': { AppError: class AppError extends Error {} },
    '../../realtime/socket': { forceLogoutOtherSessions() {} },
  });

  return { service, sessionChecks };
}

test(
  'logout subject prefers a valid access-token session over the refresh cookie',
  async () => {
    let refreshVerified = false;
    const { service, sessionChecks } = loadSessionService({
      accessPayload: { sub: 'user-1', sid: 'access-session' },
      verifyRefreshToken: () => {
        refreshVerified = true;
        return { sub: 'user-1', sid: 'refresh-session' };
      },
    });

    const subject = await service.resolveLogoutSubject({
      headers: { authorization: 'Bearer access-token' },
      cookies: { refresh: 'refresh-token' },
    });

    assert.deepEqual(plain(subject), {
      userId: 'user-1',
      sessionId: 'access-session',
    });
    assert.equal(refreshVerified, false);
    assert.deepEqual(sessionChecks, [['user-1', 'access-session']]);
  },
);

test(
  'logout subject falls back to the refresh cookie when the access token is expired',
  async () => {
    const { service, sessionChecks } = loadSessionService({
      verifyAccessToken: () => {
        throw new Error('jwt expired');
      },
      refreshPayload: { sub: 'user-2', sid: 'cookie-session' },
    });

    const subject = await service.resolveLogoutSubject({
      headers: { authorization: 'Bearer expired-access-token' },
      cookies: { refresh: 'valid-refresh-token' },
    });

    assert.deepEqual(plain(subject), {
      userId: 'user-2',
      sessionId: 'cookie-session',
    });
    assert.deepEqual(sessionChecks, [['user-2', 'cookie-session']]);
  },
);

test(
  'logout subject falls back to refresh cookie when the access session was revoked',
  async () => {
    const { service, sessionChecks } = loadSessionService({
      accessPayload: { sub: 'user-1', sid: 'revoked-access-session' },
      refreshPayload: { sub: 'user-1', sid: 'valid-cookie-session' },
      validSession: async (_userId, sessionId) =>
        sessionId === 'valid-cookie-session',
    });

    const subject = await service.resolveLogoutSubject({
      headers: { authorization: 'Bearer stale-access-token' },
      cookies: { refresh: 'valid-refresh-token' },
    });

    assert.deepEqual(plain(subject), {
      userId: 'user-1',
      sessionId: 'valid-cookie-session',
    });
    assert.deepEqual(sessionChecks, [
      ['user-1', 'revoked-access-session'],
      ['user-1', 'valid-cookie-session'],
    ]);
  },
);

test(
  'logout subject is null when both presented sessions are invalid',
  async () => {
    const { service, sessionChecks } = loadSessionService({
      validSession: async () => false,
    });

    const subject = await service.resolveLogoutSubject({
      headers: { authorization: 'Bearer stale-access-token' },
      cookies: { refresh: 'stale-refresh-token' },
    });

    assert.equal(subject, null);
    assert.equal(sessionChecks.length, 2);
  },
);

function loadLogoutRoute({
  subject,
  revokedSessionId = 'current-session',
  revokeError,
} = {}) {
  const routes = new Map();
  const calls = {
    revoke: [],
    forceLogout: [],
    clearCookie: 0,
  };
  const router = {
    post(route, ...handlers) {
      routes.set(route, handlers);
    },
  };

  load('routes/auth/session.routes.ts', {
    '../../config/env': {
      env: { CLIENT_URL: 'http://localhost', NODE_ENV: 'test' },
    },
    '../../middleware/sessionOrigin': {
      sessionOrigin: () => (_req, _res, next) => next(),
    },
    express: { Router: () => router },
    '../../lib/asyncHandler': { asyncHandler: (handler) => handler },
    '../../lib/errors': {
      AppError: class AppError extends Error {
        constructor(statusCode, message) {
          super(message);
          this.statusCode = statusCode;
        }
      },
    },
    '../../lib/authTokens': {
      setRefreshCookie() {},
      clearRefreshCookie() {
        calls.clearCookie++;
      },
      getRefreshCookieName: () => 'refresh',
    },
    '../../lib/session': {
      revokeSession: async (userId, sessionId) => {
        calls.revoke.push([userId, sessionId]);
        if (revokeError) throw revokeError;
        return revokedSessionId;
      },
    },
    '../../realtime/socket': {
      forceLogoutSession: async (...args) => {
        calls.forceLogout.push(args);
      },
    },
    './session.service': {
      refreshUserSession: async () => ({
        accessToken: 'access',
        refreshToken: 'refresh',
        rememberMe: true,
      }),
      resolveLogoutSubject: async () => subject ?? null,
    },
  });

  return { handlers: routes.get('/logout'), calls };
}

test(
  'logout revokes and disconnects only the resolved device session',
  async () => {
    const subject = { userId: 'user-1', sessionId: 'older-refresh-session' };
    const { handlers, calls } = loadLogoutRoute({
      subject,
      revokedSessionId: 'current-rotated-session',
    });
    const response = {
      body: null,
      json(body) {
        this.body = body;
        return this;
      },
    };

    await handlers[1]({ headers: {}, cookies: {} }, response);

    assert.deepEqual(calls.revoke, [['user-1', 'older-refresh-session']]);
    assert.deepEqual(calls.forceLogout, [
      ['user-1', 'current-rotated-session', 'logged-out'],
    ]);
    assert.equal(calls.clearCookie, 1);
    assert.deepEqual(plain(response.body), { message: 'خارج شدی' });
  },
);

test(
  'logout without a valid session still clears the refresh cookie',
  async () => {
    const { handlers, calls } = loadLogoutRoute({ subject: null });
    const response = {
      body: null,
      json(body) {
        this.body = body;
        return this;
      },
    };

    await handlers[1]({ headers: {}, cookies: {} }, response);

    assert.deepEqual(calls.revoke, []);
    assert.deepEqual(calls.forceLogout, []);
    assert.equal(calls.clearCookie, 1);
    assert.deepEqual(plain(response.body), { message: 'خارج شدی' });
  },
);

test(
  'logout clears the refresh cookie when session revocation fails',
  async () => {
    const unavailable = new Error('Redis offline');
    const { handlers, calls } = loadLogoutRoute({
      subject: { userId: 'user-1', sessionId: 'session-1' },
      revokeError: unavailable,
    });
    const response = {
      json() {
        throw new Error(
          'logout must not report success after a failed revocation',
        );
      },
    };

    await assert.rejects(
      handlers[1]({ headers: {}, cookies: {} }, response),
      (error) => error === unavailable,
    );

    assert.equal(calls.clearCookie, 1);
    assert.deepEqual(calls.forceLogout, []);
  },
);
