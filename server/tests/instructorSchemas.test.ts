import test from 'node:test';
import assert from 'node:assert/strict';

import {
  instructorIdParamsSchema,
  instructorStatusQuerySchema,
} from '../src/validation/instructorSchemas';

test('instructor status query defaults missing and empty values to Pending', () => {
  const missing = instructorStatusQuerySchema.parse({});
  const empty = instructorStatusQuerySchema.parse({ status: '' });

  assert.equal(missing.status, 'Pending');
  assert.equal(empty.status, 'Pending');
});

test('instructor status query accepts only supported approval statuses', () => {
  for (const status of ['Pending', 'Approved', 'Rejected']) {
    const parsed = instructorStatusQuerySchema.parse({ status });
    assert.equal(parsed.status, status);
  }

  const unsupported = instructorStatusQuerySchema.safeParse({
    status: 'Suspended',
  });
  const repeated = instructorStatusQuerySchema.safeParse({
    status: ['Pending'],
  });

  assert.equal(unsupported.success, false);
  assert.equal(repeated.success, false);
});

test('instructor id params require a non-empty bounded string', () => {
  const valid = instructorIdParamsSchema.parse({ id: 'user_123' });
  const empty = instructorIdParamsSchema.safeParse({ id: '' });
  const whitespace = instructorIdParamsSchema.safeParse({ id: '   ' });
  const tooLong = instructorIdParamsSchema.safeParse({
    id: 'x'.repeat(129),
  });

  assert.equal(valid.id, 'user_123');
  assert.equal(empty.success, false);
  assert.equal(whitespace.success, false);
  assert.equal(tooLong.success, false);
});
