const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const jwt = require('jsonwebtoken');

function load(filename) {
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
      console,
      process,
      Buffer,
      setTimeout,
      clearTimeout,
      require: (name) =>
        name.startsWith('.')
          ? load(path.resolve(path.dirname(filename), name + '.ts'))
          : require(name),
    },
    { filename },
  );
  return module.exports;
}

const {
  GENERAL_API_RATE_LIMITS,
  getGeneralApiRateLimitBucketKey,
  getGeneralApiRateLimitKey,
  getGeneralApiRateLimitMax,
  isExamAttemptRequest,
  isUnauthenticatedPublicContentRead,
  shouldSkipGeneralApiRateLimit,
} = load(path.resolve(__dirname, '../src/middleware/generalApiRateLimiter.ts'));

function request(pathname, options = {}) {
  return {
    path: pathname,
    method: options.method ?? 'GET',
    ip: options.ip ?? '203.0.113.42',
    headers: options.authorization
      ? { authorization: options.authorization }
      : {},
  };
}

function verifyKnownToken(token) {
  if (token !== 'valid-access-token') throw new Error('invalid token');
  return { sub: 'student-123' };
}

test(
  'API limiter keys valid Bearer requests by user id rather than shared IP',
  () => {
    const req = request('/students', {
      authorization: 'Bearer valid-access-token',
    });
    assert.equal(
      getGeneralApiRateLimitKey(req, verifyKnownToken),
      'user:student-123',
    );
    assert.equal(
      getGeneralApiRateLimitBucketKey(req, verifyKnownToken),
      'api:user:student-123',
    );
  },
);

test(
  'API limiter verifies a real signed access token before using its subject',
  () => {
    const token = jwt.sign(
      { sub: 'verified-user-1', role: 'Student', sid: 'test-session-1' },
      process.env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: 60 },
    );
    assert.equal(
      getGeneralApiRateLimitKey(
        request('/students', { authorization: `Bearer ${token}` }),
      ),
      'user:verified-user-1',
    );
  },
);

test(
  'API limiter falls back to normalized IP for missing, malformed and invalid tokens',
  () => {
    assert.equal(
      getGeneralApiRateLimitKey(request('/auth/login'), verifyKnownToken),
      'ip:203.0.113.42',
    );
    assert.equal(
      getGeneralApiRateLimitKey(
        request('/auth/login', { authorization: 'Basic not-a-bearer' }),
        verifyKnownToken,
      ),
      'ip:203.0.113.42',
    );
    assert.equal(
      getGeneralApiRateLimitKey(
        request('/auth/login', { authorization: 'Bearer expired-token' }),
        verifyKnownToken,
      ),
      'ip:203.0.113.42',
    );
  },
);

test('IPv6 IP fallback groups addresses by /56 subnet', () => {
  const first = getGeneralApiRateLimitKey(
    request('/auth/login', { ip: '2001:db8:abcd:1200::1' }),
    verifyKnownToken,
  );
  const sameSubnet = getGeneralApiRateLimitKey(
    request('/auth/login', { ip: '2001:db8:abcd:12ff::2' }),
    verifyKnownToken,
  );
  const differentSubnet = getGeneralApiRateLimitKey(
    request('/auth/login', { ip: '2001:db8:abcd:1300::1' }),
    verifyKnownToken,
  );
  assert.equal(first, 'ip:2001:db8:abcd:1200::/56');
  assert.equal(sameSubnet, first);
  assert.notEqual(differentSubnet, first);
});

test(
  'health and metrics are skipped but exam attempts use a high independent budget',
  () => {
    assert.equal(shouldSkipGeneralApiRateLimit(request('/health')), true);
    assert.equal(shouldSkipGeneralApiRateLimit(request('/health/ready')), true);
    assert.equal(shouldSkipGeneralApiRateLimit(request('/metrics')), true);
    assert.equal(shouldSkipGeneralApiRateLimit(request('/metrics/')), true);
    assert.equal(shouldSkipGeneralApiRateLimit(request('/students')), false);

    const autosave = request('/exams/exam-42/attempts/answers', {
      method: 'PATCH',
      authorization: 'Bearer valid-access-token',
    });
    const finish = request('/exams/exam-42/attempts/finish', {
      method: 'POST',
      authorization: 'Bearer valid-access-token',
    });
    assert.equal(isExamAttemptRequest(autosave), true);
    assert.equal(isExamAttemptRequest(finish), true);
    assert.equal(
      getGeneralApiRateLimitMax(autosave, verifyKnownToken),
      GENERAL_API_RATE_LIMITS.examAttemptMax,
    );
    assert.equal(
      getGeneralApiRateLimitBucketKey(autosave, verifyKnownToken),
      'exam-attempt:user:student-123',
    );
  },
);

test(
  'unauthenticated public blog/CMS reads receive an independent stricter bucket',
  () => {
    const publicReads = [
      request('/blog'),
      request('/blog/published-post'),
      request('/cms'),
    ];
    for (const req of publicReads) {
      assert.equal(
        isUnauthenticatedPublicContentRead(req, verifyKnownToken),
        true,
      );
      assert.equal(
        getGeneralApiRateLimitMax(req, verifyKnownToken),
        GENERAL_API_RATE_LIMITS.publicReadMax,
      );
      assert.match(
        getGeneralApiRateLimitBucketKey(req, verifyKnownToken),
        /^public-read:ip:/,
      );
    }
  },
);

test(
  'admin paths and authenticated public reads keep the ordinary API budget',
  () => {
    const protectedReads = [
      request('/blog/admin'),
      request('/blog/admin/draft-1'),
      request('/cms/admin/drafts'),
      request('/cms', { authorization: 'Bearer valid-access-token' }),
    ];
    for (const req of protectedReads) {
      assert.equal(
        isUnauthenticatedPublicContentRead(req, verifyKnownToken),
        false,
      );
      assert.equal(
        getGeneralApiRateLimitMax(req, verifyKnownToken),
        GENERAL_API_RATE_LIMITS.generalMax,
      );
      assert.match(
        getGeneralApiRateLimitBucketKey(req, verifyKnownToken),
        /^api:/,
      );
    }
  },
);

test('public content limits apply only to GET requests', () => {
  const write = request('/blog', { method: 'POST' });
  assert.equal(
    isUnauthenticatedPublicContentRead(write, verifyKnownToken),
    false,
  );
  assert.equal(
    getGeneralApiRateLimitMax(write, verifyKnownToken),
    GENERAL_API_RATE_LIMITS.generalMax,
  );
});
