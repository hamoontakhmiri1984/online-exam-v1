const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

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
      Buffer,
      setTimeout,
      clearTimeout,
      console,
    },
    { filename },
  );

  return module.exports;
}

function authTokens({
  verify,
  getDel,
  resetSecret = 'test-reset-secret-distinct-1234567890',
}) {
  const usedSecrets = { sign: [], verify: [] };
  const jwt = {
    sign: (_payload, secret) => {
      usedSecrets.sign.push(secret);
      return 'signed-token';
    },
    verify: (token, secret, options) => {
      usedSecrets.verify.push(secret);
      return verify(token, secret, options);
    },
  };
  const api = load('lib/authTokens.ts', {
    crypto: require('node:crypto'),
    jsonwebtoken: { __esModule: true, default: jwt },
    '../config/env': {
      env: {
        JWT_ACCESS_SECRET: 'test-access-secret-distinct-1234567890',
        JWT_REFRESH_SECRET: 'test-refresh-secret-distinct-1234567890',
        JWT_RESET_SECRET: resetSecret,
        JWT_REFRESH_EXPIRES_IN: '30d',
        NODE_ENV: 'test',
      },
    },
    './jwt': {
      signAccessToken: () => 'access',
      signRefreshToken: () => 'refresh',
    },
    './session': {
      createSession: async () => 'sid',
      rotateSessionWithGrace: async () => 'sid',
    },
    './duration': { durationToSeconds: () => 30 * 24 * 60 * 60 },
    './redis': {
      redis: {
        getDel: getDel ?? (async () => 'student-1'),
        set: async () => 'OK',
      },
    },
  });
  return { ...api, usedSecrets };
}

test('reset tickets use a dedicated signing secret', async () => {
  const api = authTokens({
    verify: () => ({
      sub: 'student-1',
      purpose: 'RESET_PASSWORD',
      jti: 'ticket-id',
    }),
  });

  await api.signResetTicket('student-1');
  await api.verifyResetTicket('signed-token');

  assert.deepEqual(api.usedSecrets.sign, [
    'test-reset-secret-distinct-1234567890',
  ]);
  assert.deepEqual(api.usedSecrets.verify, [
    'test-reset-secret-distinct-1234567890',
  ]);
  assert.notEqual(
    api.usedSecrets.sign[0],
    'test-access-secret-distinct-1234567890',
  );
  assert.notEqual(
    api.usedSecrets.sign[0],
    'test-refresh-secret-distinct-1234567890',
  );
});

test('local reset-ticket key is domain-separated when no explicit key is configured', async () => {
  const api = authTokens({
    resetSecret: '',
    verify: () => ({
      sub: 'student-1',
      purpose: 'RESET_PASSWORD',
      jti: 'ticket-id',
    }),
  });

  await api.signResetTicket('student-1');
  await api.verifyResetTicket('signed-token');

  assert.equal(api.usedSecrets.sign[0], api.usedSecrets.verify[0]);
  assert.notEqual(
    api.usedSecrets.sign[0],
    'test-access-secret-distinct-1234567890',
  );
  assert.notEqual(
    api.usedSecrets.sign[0],
    'test-refresh-secret-distinct-1234567890',
  );
});

test('invalid or expired JWT is represented as an invalid reset ticket', async () => {
  const api = authTokens({
    verify: () => {
      throw new Error('jwt expired');
    },
  });

  await assert.rejects(
    api.verifyResetTicket('expired-token'),
    (error) => error instanceof api.InvalidResetTicketError,
  );
});

test('consumed or mismatched Redis ticket is represented as invalid', async () => {
  const api = authTokens({
    verify: () => ({
      sub: 'student-1',
      purpose: 'RESET_PASSWORD',
      jti: 'ticket-id',
    }),
    getDel: async () => null,
  });

  await assert.rejects(
    api.verifyResetTicket('valid-jwt'),
    (error) => error instanceof api.InvalidResetTicketError,
  );
});

test('Redis outage propagates and is not classified as an invalid ticket', async () => {
  const outage = new Error('ECONNREFUSED');
  const api = authTokens({
    verify: () => ({
      sub: 'student-1',
      purpose: 'RESET_PASSWORD',
      jti: 'ticket-id',
    }),
    getDel: async () => {
      throw outage;
    },
  });

  await assert.rejects(
    api.verifyResetTicket('valid-jwt'),
    (error) => error === outage,
  );
});

class InvalidResetTicketError extends Error {}

function passwordService(verifyResetTicket) {
  class AppError extends Error {
    constructor(statusCode, message) {
      super(message);
      this.statusCode = statusCode;
    }
  }
  const userUpdates = [];
  const mocks = {
    '../../../lib/logger': { logEvent() {} },
    '../../../lib/prisma': {
      prisma: {
        user: {
          update: async (args) => {
            userUpdates.push(args);
            return {};
          },
        },
      },
    },
    '../../../lib/username': { normalizeUsername: (value) => value },
    '../../../lib/password': {
      verifyPassword: async () => true,
      verifyAgainstDummy: async () => {},
      hashPassword: async () => 'password-hash',
    },
    '../../../lib/captcha': { verifyCaptcha: async () => true },
    '../../../lib/authTokens': {
      issueTokenPair: async () => ({}),
      verifyResetTicket,
      InvalidResetTicketError,
    },
    '../../../lib/session': { revokeSession: async () => {} },
    '../../../lib/loginSecurity': {
      isAccountLocked: async () => false,
      registerFailedAttempt: async () => {},
      clearFailedAttempts: async () => {},
      isCaptchaRequired: async () => false,
      registerIpFailure: async () => {},
      clearIpFailures: async () => {},
    },
    '../../../lib/notifications': { notifyUser: async () => {} },
    '../../../realtime/socket': { forceLogoutOtherSessions() {} },
    '../../../lib/errors': {
      AppError,
      badRequest: (message) => new AppError(400, message),
    },
    '../auth.helpers': {
      instructorApprovalBlockMessage: () => null,
      resolveIdentifier: () => null,
    },
  };

  return {
    api: load('routes/auth/password/password.service.ts', mocks),
    userUpdates,
    InvalidResetTicketError,
  };
}

test('password service maps only invalid tickets to HTTP 400', async () => {
  const invalid = passwordService(async () => {
    throw new InvalidResetTicketError();
  });
  await assert.rejects(
    invalid.api.resetPassword('expired-token', 'SecurePass123'),
    (error) => error.statusCode === 400,
  );

  const outage = new Error('Redis unavailable');
  const unavailable = passwordService(async () => {
    throw outage;
  });
  await assert.rejects(
    unavailable.api.resetPassword('valid-token', 'SecurePass123'),
    (error) => error === outage,
  );
  assert.equal(unavailable.userUpdates.length, 0);
});
