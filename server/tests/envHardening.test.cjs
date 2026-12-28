const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
const code = ts.transpileModule(
  fs.readFileSync(require.resolve('../src/config/env.ts'), 'utf8'),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  },
).outputText;
const base = {
  DATABASE_URL: '***localhost/test',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
};
const prod = {
  ...base,
  NODE_ENV: 'production',
  JWT_ACCESS_SECRET: 'test-access-production-secret-distinct-123456',
  JWT_REFRESH_SECRET: 'test-refresh-production-secret-distinct-987654',
  JWT_RESET_SECRET: 'test-reset-production-secret-distinct-246810',
  OTP_EMAIL_FROM: 'noreply@exam-platform.ir',
  ZARINPAL_SANDBOX: 'false',
  ZARINPAL_MERCHANT_ID: 'real-merchant',
  CLIENT_URL: 'https://exam.example.com',
  S3_ACCESS_KEY_ID: 'real-access',
  S3_SECRET_ACCESS_KEY: 'real-secret',
};
function parse(env) {
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    process: { env },
    URL,
    require: (name) =>
      name === 'dotenv'
        ? { config() {} }
        : name.endsWith('/logger')
          ? { logEvent() {} }
          : require(name),
  });
  return module.exports.env;
}
test('Google is optional in development and production', () => {
  assert.equal(parse(base).GOOGLE_CLIENT_ID, '');
  assert.equal(parse(prod).GOOGLE_CLIENT_ID, '');
});

const staging = {
  ...prod,
  DEPLOYMENT_ENV: 'staging',
  ZARINPAL_SANDBOX: 'true',
  ZARINPAL_MERCHANT_ID: 'sandbox-merchant',
};

test(
  'staging uses production runtime checks while allowing the payment sandbox',
  () => {
    const parsed = parse(staging);
    assert.equal(parsed.NODE_ENV, 'production');
    assert.equal(parsed.DEPLOYMENT_ENV, 'staging');
    assert.equal(parsed.ZARINPAL_SANDBOX, true);
  },
);

test('deployment identities cannot run with a development runtime', () => {
  assert.throws(() => parse({ ...base, DEPLOYMENT_ENV: 'staging' }));
  assert.throws(() => parse({ ...base, DEPLOYMENT_ENV: 'production' }));
});

test('staging does not bypass production storage or HTTPS checks', () => {
  assert.throws(() =>
    parse({ ...staging, S3_ACCESS_KEY_ID: 'minioadmin' }),
  );
  assert.throws(() =>
    parse({ ...staging, CLIENT_URL: 'http://staging.example.com' }),
  );
  assert.throws(() =>
    parse({
      ...staging,
      ZARINPAL_MERCHANT_ID: '00000000-0000-0000-0000-000000000000',
    }),
  );
});

test(
  'production rejects sandbox payments, including an explicit production identity',
  () => {
    assert.throws(() => parse({ ...prod, ZARINPAL_SANDBOX: 'true' }));
    assert.throws(() =>
      parse({
        ...prod,
        DEPLOYMENT_ENV: 'production',
        ZARINPAL_SANDBOX: 'true',
      }),
    );
  },
);

test('unknown deployment environments are rejected', () => {
  assert.throws(() =>
    parse({ ...prod, DEPLOYMENT_ENV: 'preview' }),
  );
});
test('signed URL expiry defaults to five minutes and accepts the SigV4 limits', () => {
  assert.equal(parse(base).SIGNED_URL_EXPIRES_IN, 300);
  for (const [value, expected] of [
    ['1', 1],
    ['300', 300],
    ['604800', 604800],
  ]) {
    assert.equal(
      parse({ ...base, SIGNED_URL_EXPIRES_IN: value }).SIGNED_URL_EXPIRES_IN,
      expected,
    );
  }
});

for (const SIGNED_URL_EXPIRES_IN of [
  '',
  '0',
  '-1',
  '1.5',
  '300seconds',
  '604801',
  '999999999999999999999999999999',
]) {
  test(`rejects invalid signed URL expiry ${SIGNED_URL_EXPIRES_IN}`, () => {
    assert.throws(() => parse({ ...base, SIGNED_URL_EXPIRES_IN }));
  });
}
for (const CLIENT_URL of [
  'http://example.com',
  'https://localhost',
  'https://localhost.',
  'https://[::]',
  'https://[::ffff:127.0.0.1]',
  'https://app.localhost',
  'https://127.0.0.1',
  'https://[::1]',
  'https://0.0.0.0',
  '***example.com',
  'not-a-url',
]) {
  test(`production rejects unsafe CLIENT_URL ${CLIENT_URL}`, () =>
    assert.throws(() => parse({ ...prod, CLIENT_URL })));
}
for (const key of ['S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
  test(`production rejects missing/default ${key}`, () => {
    for (const value of [undefined, '', 'minioadmin', ' MINIOADMIN '])
      assert.throws(() => parse({ ...prod, [key]: value }));
  });
}

for (const OTP_EMAIL_FROM of [
  '',
  'noreply@yourdomain.com',
  'noreply@example.com',
  'not-an-email',
]) {
  test(`rejects invalid OTP sender ${OTP_EMAIL_FROM}`, () => {
    assert.throws(() => parse({ ...prod, OTP_EMAIL_FROM }));
    assert.throws(() =>
      parse({ ...base, RESEND_API_KEY: 'configured', OTP_EMAIL_FROM }),
    );
  });
}
test('configured email provider uses the explicit sender', () => {
  assert.equal(
    parse({
      ...base,
      RESEND_API_KEY: 'configured',
      OTP_EMAIL_FROM: 'otp@exam-platform.ir',
    }).OTP_EMAIL_FROM,
    'otp@exam-platform.ir',
  );
});

test('production rejects missing, example, repeated and shared reset secrets', () => {
  for (const value of [
    undefined,
    '',
    'short',
    'replace-with-a-dedicated-reset-secret-at-least-32-characters',
  ]) {
    assert.throws(() => parse({ ...prod, JWT_RESET_SECRET: value }));
  }
  for (const key of [
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'JWT_RESET_SECRET',
  ]) {
    for (const value of [
      'replace-with-your-own-secret-at-least-32-characters',
      'a'.repeat(40),
    ]) {
      assert.throws(() => parse({ ...prod, [key]: value }));
    }
  }
  assert.throws(() =>
    parse({ ...prod, JWT_REFRESH_SECRET: prod.JWT_ACCESS_SECRET }),
  );
  assert.throws(() =>
    parse({ ...prod, JWT_RESET_SECRET: prod.JWT_ACCESS_SECRET }),
  );
  assert.throws(() =>
    parse({ ...prod, JWT_RESET_SECRET: prod.JWT_REFRESH_SECRET }),
  );
});
