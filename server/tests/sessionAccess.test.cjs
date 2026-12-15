const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Unit tests with explicit DB/Redis/token doubles; no external services required.
function load(relative, mocks = {}, globals = {}) {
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
        if (name.endsWith('/logger')) return { logEvent() {} };
        throw new Error(`Unmocked import: ${name}`);
      },
      console: { error() {} },
      ...globals,
    },
    { filename },
  );
  return module.exports;
}
const errors = load('lib/errors.ts');
const policy = load('lib/accountAccess.ts');
const payload = {
  sub: 'teacher',
  sid: 'session',
  role: 'Instructor',
  rememberMe: true,
};

function setup({ status = 'Approved', dbError, redisError, revokeError } = {}) {
  const calls = { rotate: 0, revoke: 0, disconnect: 0 };
  const prisma = {
    user: {
      findUnique: async () => {
        if (dbError) throw dbError;
        return { id: 'teacher', role: 'Instructor', approvalStatus: status };
      },
    },
  };
  const session = {
    isSessionValid: async () => {
      if (redisError) throw redisError;
      return true;
    },
    revokeSession: async () => {
      calls.revoke++;
      if (revokeError) throw revokeError;
    },
  };
  const jwt = {
    verifyAccessToken: () => payload,
    verifyRefreshToken: () => payload,
  };
  const service = load('routes/auth/session.service.ts', {
    '../../lib/prisma': { prisma },
    '../../lib/jwt': jwt,
    '../../lib/session': session,
    '../../lib/accountAccess': policy,
    '../../lib/errors': errors,
    '../../lib/authTokens': {
      getRefreshCookieName: () => 'refresh',
      issueRefreshedTokenPair: async () => {
        calls.rotate++;
        return { accessToken: 'access', refreshToken: 'refresh' };
      },
    },
    '../../realtime/socket': {
      forceLogoutOtherSessions: () => {
        calls.disconnect++;
      },
    },
  });
  const middleware = load('middleware/requireAuth.ts', {
    '../lib/userAuthCache': {
      getUserAuthSnapshot: async (userId, loadUser) =>
        loadUser
          ? loadUser()
          : prisma.user.findUnique({
              where: { id: userId },
              select: { role: true, approvalStatus: true },
            }),
    },
    '../lib/prisma': { prisma },
    '../lib/session': session,
    '../lib/jwt': jwt,
    '../lib/accountAccess': policy,
  });
  return { service, middleware, calls };
}

for (const status of ['Pending', 'Rejected']) {
  test(`${status}: refresh denied even when Redis revocation fails`, async () => {
    const { service, calls } = setup({
      status,
      revokeError: new Error('Redis offline'),
    });
    await assert.rejects(
      service.refreshUserSession('token'),
      (e) => e.statusCode === 401,
    );
    assert.equal(calls.rotate, 0);
    assert.equal(calls.revoke, 1);
    assert.equal(calls.disconnect, 1);
  });
  test(`${status}: old access token cannot pass requireAuth`, async () => {
    const { middleware } = setup({ status });
    let responseStatus,
      nextCalled = false;
    const req = { headers: { authorization: 'Bearer token' } };
    const res = {
      status(value) {
        responseStatus = value;
        return this;
      },
      json() {},
    };
    await middleware.requireAuth(req, res, () => {
      nextCalled = true;
    });
    assert.equal(responseStatus, 401);
    assert.equal(nextCalled, false);
    assert.equal(req.user, undefined);
  });
}

test('Approved: refresh still succeeds', async () => {
  const { service, calls } = setup();
  const result = await service.refreshUserSession('token');
  assert.equal(result.accessToken, 'access');
  assert.equal(calls.rotate, 1);
  assert.equal(calls.revoke, 0);
});

for (const failure of ['dbError', 'redisError']) {
  test(`${failure}: infrastructure failure is not converted to 401`, async () => {
    const outage = new Error('temporarily unavailable');
    const { service, middleware } = setup({ [failure]: outage });
    await assert.rejects(
      service.refreshUserSession('token'),
      (e) => e === outage,
    );
    let forwarded;
    await middleware.requireAuth(
      { headers: { authorization: 'Bearer token' } },
      {
        status() {
          throw new Error('unexpected HTTP auth error');
        },
      },
      (error) => {
        forwarded = error;
      },
    );
    assert.equal(forwarded, outage);
  });
}

test('Reject retry retries revocation after partial failure', async () => {
  const routes = {};
  const router = {
    use() {},
    get() {},
    patch() {},
    delete() {},
    post(route, handler) {
      routes[route] = handler;
    },
  };
  let user = {
    id: 'teacher',
    role: 'Instructor',
    approvalStatus: 'Approved',
    name: null,
    email: null,
    phone: null,
    username: null,
    createdAt: new Date(),
  };
  let revocations = 0,
    updates = 0,
    disconnected = 0,
    audits = 0;
  load('routes/admin/instructors.routes.ts', {
    express: { Router: () => router },
    '../../lib/prisma': {
      prisma: {
        user: {
          findUnique: async () => user,
          update: async ({ data }) => {
            updates++;
            user = { ...user, ...data };
            return user;
          },
        },
        $transaction: async (fn) =>
          fn({
            user: {
              update: async ({ data }) => {
                updates++;
                user = { ...user, ...data };
                return user;
              },
            },
          }),
      },
    },
    '../../lib/adminAudit': {
      recordAdminAction: async () => {
        audits++;
      },
    },
    '../../lib/notifications': { notifyUser: async () => {} },
    '../../lib/userAuthCache': { invalidateUserAuthCache: async () => {} },
    '../../lib/session': {
      revokeSession: async () => {
        revocations++;
        if (revocations === 1) throw new Error('Redis offline');
      },
    },
    '../../realtime/socket': {
      forceLogoutOtherSessions: () => {
        disconnected++;
      },
    },
    '../../lib/asyncHandler': { asyncHandler: (fn) => fn },
    '../../lib/errors': errors,
    '../../validation/instructorSchemas': {
      instructorIdParamsSchema: {
        safeParse: (input) => ({ success: true, data: input }),
      },
      instructorStatusQuerySchema: {
        safeParse: (input) => ({
          success: true,
          data: { status: input?.status ?? 'Pending' },
        }),
      },
    },
    './instructors.service': { serializeInstructor: (u) => u },
  });
  const handler = routes['/:id/reject'];
  const req = { params: { id: 'teacher' }, user: { sub: 'admin' } };
  const res = { json() {} };
  await assert.rejects(handler(req, res), /Redis offline/);
  assert.equal(user.approvalStatus, 'Rejected');
  await handler(req, res);
  assert.equal(revocations, 2);
  assert.equal(updates, 1);
  assert.equal(audits, 1, 'audit written once, not on retry');
  assert.equal(disconnected, 1);
});

function setupSocket() {
  let server, sweep;
  class Server {
    sockets = { sockets: new Map(), adapter: { rooms: new Map() } };
    constructor() {
      server = this;
    }
    use(handler) {
      this.authenticate = handler;
    }
    on() {}
  }
  const api = load(
    'realtime/socket.ts',
    {
      'socket.io': { Server },
      '../lib/periodicTask': {
        periodicTask(run) {
          sweep = run;
          return async () => {};
        },
      },
      '../lib/jwt': { verifyAccessToken: () => payload },
      '../config/env': { env: { CLIENT_URL: 'http://localhost' } },
      '../lib/session': {
        isSessionValid: async () => true,
        getActiveSessionId: async () => 'sid',
      },
      '../lib/userAuthCache': {
        getUserAuthSnapshot: async () => ({
          role: 'Instructor',
          approvalStatus: 'Rejected',
        }),
      },
      '../lib/prisma': {
        prisma: {
          user: {
            findUnique: async () => ({
              role: 'Instructor',
              approvalStatus: 'Rejected',
            }),
          },
        },
      },
      '../lib/accountAccess': policy,
      '../lib/codespacesOrigin': {
        isCodespacesClientOrigin: () => false,
      },
    },
    {
      URL,
      setInterval(fn) {
        sweep = fn;
        return { unref() {} };
      },
    },
  );
  api.initSocket({});
  return { server, sweep };
}

test('Rejected instructor cannot reconnect a socket with an old valid session', async () => {
  const { server } = setupSocket();
  let error;
  await server.authenticate(
    { handshake: { auth: { token: 'token' } }, data: {} },
    (e) => {
      error = e;
    },
  );
  assert.equal(error.message, 'session-expired');
});

test('Socket sweep disconnects rejected instructor even if Redis session remains', async () => {
  const { server, sweep } = setupSocket();
  let disconnected = false;
  server.sockets.sockets.set('socket', {
    data: { userId: 'teacher', sessionId: 'sid', role: 'Instructor' },
    emit() {},
    disconnect() {
      disconnected = true;
    },
  });
  server.sockets.adapter.rooms.set('user:teacher', new Set(['socket']));
  await sweep();
  assert.equal(disconnected, true);
});

for (const role of ['Student', 'Instructor', 'SuperAdmin']) {
  for (const state of ['deleted', 'changed', 'active', 'outage']) {
    test(`${role}: requireAuth checks current account (${state}) despite valid Redis session`, async () => {
      const failure = Error('database unavailable');
      const middleware = load('middleware/requireAuth.ts', {
        '../lib/jwt': {
          verifyAccessToken: () => ({ sub: 'user', role, sid: 'session' }),
        },
        '../lib/session': { isSessionValid: async () => true },
        '../lib/prisma': {
          prisma: { user: { findUnique: async () => null } },
        },
        '../lib/accountAccess': policy,
        '../lib/userAuthCache': {
          getUserAuthSnapshot: async () => {
            if (state === 'outage') throw failure;
            return state === 'deleted'
              ? null
              : {
                  role: state === 'changed' ? 'Other' : role,
                  approvalStatus: 'Approved',
                };
          },
        },
      });
      let status,
        calls = 0,
        error;
      const req = { headers: { authorization: 'Bearer valid' } };
      await middleware.requireAuth(
        req,
        {
          status(s) {
            status = s;
            return this;
          },
          json() {},
        },
        (err) => {
          calls++;
          error = err;
        },
      );
      if (state === 'active') {
        assert.equal(calls, 1);
        assert.equal(req.user.role, role);
      } else if (state === 'outage') {
        assert.equal(error, failure);
        assert.equal(status, undefined);
      } else {
        assert.equal(status, 401);
        assert.equal(calls, 0);
        assert.equal(req.user, undefined);
      }
    });
  }
}
