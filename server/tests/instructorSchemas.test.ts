import test from 'node:test';
import assert from 'node:assert/strict';

import {
  instructorIdParamsSchema,
  instructorStatusQuerySchema,
} from '../src/validation/instructorSchemas';

test(
  'instructor status query defaults missing and empty values to Pending',
  () => {
    assert.deepEqual(instructorStatusQuerySchema.parse({}), {
      status: 'Pending',
    });
    assert.deepEqual(instructorStatusQuerySchema.parse({ status: '' }), {
      status: 'Pending',
    });
  },
);

test(
  'instructor status query accepts only supported approval statuses',
  () => {
    for (const status of ['Pending', 'Approved', 'Rejected']) {
      assert.equal(
        instructorStatusQuerySchema.parse({ status }).status,
        status,
      );
    }

    assert.equal(
      instructorStatusQuerySchema.safeParse({ status: 'Suspended' }).success,
      false,
    );
    assert.equal(
      instructorStatusQuerySchema.safeParse({ status: ['Pending'] }).success,
      false,
    );
  },
);

test('instructor id params require a non-empty bounded string', () => {
  assert.deepEqual(instructorIdParamsSchema.parse({ id: 'user_123' }), {
    id: 'user_123',
  });
  assert.equal(
    instructorIdParamsSchema.safeParse({ id: '' }).success,
    false,
  );
  assert.equal(
    instructorIdParamsSchema.safeParse({ id: '   ' }).success,
    false,
  );
  assert.equal(
    instructorIdParamsSchema.safeParse({ id: 'x'.repeat(129) }).success,
    false,
  );
});
