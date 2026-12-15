import test from 'node:test';
import assert from 'node:assert/strict';

import { AppError, requiredRouteParam } from '../src/lib/errors';

test(
  'requiredRouteParam returns a non-empty route parameter',
  () => {
    assert.equal(requiredRouteParam('exam_123'), 'exam_123');
  },
);

test(
  'requiredRouteParam rejects missing or empty route parameters as bad requests',
  () => {
    for (const value of [undefined, '']) {
      assert.throws(
        () => requiredRouteParam(value),
        (error: unknown) =>
          error instanceof AppError &&
          error.statusCode === 400 &&
          error.isOperational,
      );
    }
  },
);
