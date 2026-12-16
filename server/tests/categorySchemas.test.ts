import test from 'node:test';
import assert from 'node:assert/strict';

import {
  adminCategoryStatusQuerySchema,
} from '../src/validation/categorySchemas';

test('admin category status query leaves missing and empty status unfiltered', () => {
  assert.equal(adminCategoryStatusQuerySchema.parse({}).status, undefined);
  assert.equal(
    adminCategoryStatusQuerySchema.parse({ status: '' }).status,
    undefined,
  );
});

test('admin category status query accepts supported statuses', () => {
  assert.equal(
    adminCategoryStatusQuerySchema.parse({ status: 'Pending' }).status,
    'Pending',
  );
  assert.equal(
    adminCategoryStatusQuerySchema.parse({ status: 'Approved' }).status,
    'Approved',
  );
});

test('admin category status query rejects unsupported and repeated values', () => {
  for (const query of [
    { status: 'Rejected' },
    { status: 'pending' },
    { status: ['Pending', 'Approved'] },
    { status: { value: 'Pending' } },
  ]) {
    assert.equal(
      adminCategoryStatusQuerySchema.safeParse(query).success,
      false,
    );
  }
});
