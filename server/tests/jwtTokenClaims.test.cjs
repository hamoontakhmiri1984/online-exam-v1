const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const jwt = require('jsonwebtoken');

function loadJwt() {
  const filename = path.join(__dirname, '../src/lib/jwt.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require(name) {
      if (name === 'jsonwebtoken') return jwt;
      if (name === '../config/env') {
        return {
          env: {
            JWT_ACCESS_SECRET: 'test-access-secret-distinct-1234567890',
            JWT_REFRESH_SECRET: 'test-refresh-secret-distinct-1234567890',
            JWT_ACCESS_EXPIRES_IN: '15m',
            JWT_REFRESH_EXPIRES_IN: '30d',
          },
        };
      }
      if (name === './duration') return { durationToSeconds: () => 60 };
      throw new Error(`Unmocked import: ${name}`);
    },
  });
  return module.exports;
}

test('refresh-token verifier accepts the expected claim contract', () => {
  const { verifyRefreshToken } = loadJwt();
  const token = jwt.sign(
    { sub: 'user-1', sid: 'session-1', rememberMe: false },
    'test-refresh-secret-distinct-1234567890',
    { algorithm: 'HS256', expiresIn: 60 },
  );

  const payload = verifyRefreshToken(token);
  assert.equal(payload.sub, 'user-1');
  assert.equal(payload.sid, 'session-1');
  assert.equal(payload.rememberMe, false);
});

test('refresh-token verifier rejects malformed claims and cross-purpose payloads', () => {
  const { verifyRefreshToken } = loadJwt();
  const invalidPayloads = [
    { sub: 1, sid: 'session-1', rememberMe: true },
    { sub: 'user-1', sid: '', rememberMe: true },
    { sub: 'user-1', sid: 'session-1', rememberMe: 'true' },
    {
      sub: 'user-1',
      sid: 'session-1',
      rememberMe: true,
      purpose: 'RESET_PASSWORD',
    },
  ];

  for (const payload of invalidPayloads) {
    const token = jwt.sign(payload, 'test-refresh-secret-distinct-1234567890', {
      algorithm: 'HS256',
      expiresIn: 60,
    });
    assert.throws(() => verifyRefreshToken(token), /invalid refresh token/);
  }
});
