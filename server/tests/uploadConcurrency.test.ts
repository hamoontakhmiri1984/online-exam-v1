import { EventEmitter } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';

import { createUploadConcurrencyLimiter } from '../src/lib/uploadConcurrency';

class FakeResponse extends EventEmitter {
  statusCode = 200;
  body: unknown;

  status(code: number) {
    this.statusCode = code;
    return this;
  }

  json(body: unknown) {
    this.body = body;
    return this;
  }
}

function call(
  middleware: ReturnType<typeof createUploadConcurrencyLimiter>,
) {
  const response = new FakeResponse();
  let passed = false;
  middleware(
    {} as never,
    response as never,
    () => {
      passed = true;
    },
  );
  return { response, passed: () => passed };
}

test('rejects uploads above the configured in-flight limit', () => {
  const limit = createUploadConcurrencyLimiter(2, 'busy');
  const first = call(limit);
  const second = call(limit);
  const third = call(limit);

  assert.equal(first.passed(), true);
  assert.equal(second.passed(), true);
  assert.equal(third.passed(), false);
  assert.equal(third.response.statusCode, 503);
  assert.deepEqual(third.response.body, { error: 'busy' });
});

test(
  'releases the slot after a successful response exactly once',
  () => {
    const limit = createUploadConcurrencyLimiter(1, 'busy');
    const first = call(limit);
    assert.equal(first.passed(), true);

    first.response.emit('finish');
    first.response.emit('close');

    const next = call(limit);
    assert.equal(next.passed(), true);
  },
);

test('releases the slot when a client disconnects during upload', () => {
  const limit = createUploadConcurrencyLimiter(1, 'busy');
  const first = call(limit);
  assert.equal(first.passed(), true);

  first.response.emit('close');

  const next = call(limit);
  assert.equal(next.passed(), true);
});

test('rejects an invalid concurrency limit', () => {
  assert.throws(() => createUploadConcurrencyLimiter(0, 'busy'), RangeError);
  assert.throws(
    () => createUploadConcurrencyLimiter(1.5, 'busy'),
    RangeError,
  );
});
