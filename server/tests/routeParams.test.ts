import test from 'node:test';
import assert from 'node:assert/strict';

import { AppError, requiredRouteParam } from '../src/lib/errors';

test('requiredRouteParam trims whitespace and accepts identifiers up to 128 characters', () => {
  assert.equal(requiredRouteParam('  exam_123  '), 'exam_123');
  assert.equal(requiredRouteParam('a'.repeat(128)), 'a'.repeat(128));
});

test('requiredRouteParam rejects missing, empty, whitespace-only and oversized values', () => {
  for (const value of [undefined, '', '   ', 'a'.repeat(129)]) {
    assert.throws(
      () => requiredRouteParam(value),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 400 &&
        error.isOperational,
    );
  }
});
