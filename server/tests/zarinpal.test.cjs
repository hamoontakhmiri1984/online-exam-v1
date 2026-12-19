const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = ts.transpileModule(
  fs.readFileSync(path.resolve(__dirname, '../src/lib/zarinpal.ts'), 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  },
).outputText;

const merchantId = '12345678-1234-1234-1234-123456789012';

function loadZarinpal(fetchImpl, sandbox = false) {
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    exports: module.exports,
    AbortSignal,
    fetch: fetchImpl,
    require(name) {
      if (name === '../config/env') {
        return {
          env: {
            ZARINPAL_SANDBOX: sandbox,
            ZARINPAL_MERCHANT_ID: merchantId,
          },
        };
      }
      throw new Error('Unexpected import: ' + name);
    },
  });
  return module.exports;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function assertVmDeepEqual(actual, expected) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
}

test('requestPayment sends toman as rial and returns the sandbox checkout URL', async () => {
  let request;
  const api = loadZarinpal(async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return jsonResponse({ data: { code: 100, authority: 'A-123' } });
  }, true);

  const result = await api.requestPayment({
    amount: 99000,
    description: 'plan checkout',
    callbackUrl: 'https://api.example.test/subscriptions/callback',
  });

  assertVmDeepEqual(result, {
    ok: true,
    authority: 'A-123',
    paymentUrl: 'https://sandbox.zarinpal.com/pg/StartPay/A-123',
  });
  assert.equal(
    request.url,
    'https://sandbox.zarinpal.com/pg/v4/payment/request.json',
  );
  assert.equal(request.options.method, 'POST');
  assert.equal(request.body.merchant_id, merchantId);
  assert.equal(request.body.currency, 'IRR');
  assert.equal(request.body.amount, 990000);
  assert.equal(
    request.body.callback_url,
    'https://api.example.test/subscriptions/callback',
  );
});

test('requestPayment rejects a response without a successful authority', async () => {
  const api = loadZarinpal(async () => jsonResponse({ data: { code: 100 } }));
  const result = await api.requestPayment({
    amount: 99000,
    description: 'plan checkout',
    callbackUrl: 'https://api.example.test/subscriptions/callback',
  });
  assert.equal(result.ok, false);
});

test('verifyPayment accepts code 100 only with a positive integer ref_id', async () => {
  let request;
  const api = loadZarinpal(async (url, options) => {
    request = { url, body: JSON.parse(options.body) };
    return jsonResponse({ data: { code: 100, ref_id: 12345 } });
  });

  const result = await api.verifyPayment({
    amount: 99000,
    authority: 'A-123',
  });

  assertVmDeepEqual(result, { ok: true, refId: 12345 });
  assert.equal(
    request.url,
    'https://payment.zarinpal.com/pg/v4/payment/verify.json',
  );
  assert.equal(request.body.merchant_id, merchantId);
  assert.equal(request.body.amount, 990000);
  assert.equal(request.body.authority, 'A-123');
});

test('verifyPayment accepts repeated-success code 101 with a valid ref_id', async () => {
  const api = loadZarinpal(async () =>
    jsonResponse({ data: { code: 101, ref_id: 12345 } }),
  );
  assertVmDeepEqual(
    await api.verifyPayment({ amount: 99000, authority: 'A-123' }),
    { ok: true, refId: 12345 },
  );
});

for (const [label, refId] of [
  ['missing', undefined],
  ['zero', 0],
  ['negative', -1],
  ['fractional', 12.5],
  ['unsafe integer', Number.MAX_SAFE_INTEGER + 1],
  ['string', '12345'],
]) {
  test(
    'verifyPayment keeps code 100 pending when ref_id is ' + label,
    async () => {
      const data = { code: 100 };
      if (refId !== undefined) data.ref_id = refId;
      const api = loadZarinpal(async () => jsonResponse({ data }));
      assertVmDeepEqual(
        await api.verifyPayment({ amount: 99000, authority: 'A-123' }),
        {
          ok: false,
          retryable: true,
          message: 'نتیجه‌ی تراکنش هنوز مشخص نشده',
        },
      );
    },
  );
}

test('verifyPayment keeps code 101 pending when ref_id is missing', async () => {
  const api = loadZarinpal(async () => jsonResponse({ data: { code: 101 } }));
  const result = await api.verifyPayment({
    amount: 99000,
    authority: 'A-123',
  });
  assert.equal(result.ok, false);
  assert.equal(result.retryable, true);
});

test('verifyPayment treats definitive provider verification errors as failed', async () => {
  const api = loadZarinpal(async () => jsonResponse({ errors: { code: -51 } }));
  const result = await api.verifyPayment({
    amount: 99000,
    authority: 'A-123',
  });
  assert.equal(result.ok, false);
  assert.equal(result.retryable, false);
});

test('verifyPayment leaves HTTP and network failures retryable', async () => {
  const serverError = loadZarinpal(async () =>
    jsonResponse({ errors: { code: -1 } }, 503),
  );
  const networkError = loadZarinpal(async () => {
    throw new Error('network unavailable');
  });

  for (const api of [serverError, networkError]) {
    const result = await api.verifyPayment({
      amount: 99000,
      authority: 'A-123',
    });
    assert.equal(result.ok, false);
    assert.equal(result.retryable, true);
  }
});
