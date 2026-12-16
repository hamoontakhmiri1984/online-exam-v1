import test from 'node:test';
import assert from 'node:assert/strict';

import {
  adminCategoryStatusQuerySchema,
} from '../src/validation/categorySchemas';

test('admin category status defaults to an unfiltered query', () => {
  assert.equal(adminCategoryStatusQuerySchema.parse({}).status, undefined);
  assert.equal(
    adminCategoryStatusQuerySchema.parse({ status: '' }).status,
    undefined,
  );
});

test('admin category status accepts only supported values', () => {
  assert.equal(
    adminCategoryStatusQuerySchema.parse({ status: 'Pending' }).status,
    'Pending',
  );
  assert.equal(
    adminCategoryStatusQuerySchema.parse({ status: 'Approved' }).status,
    'Approved',
  );

  for (const status of [
    'Rejected',
    'pending',
    ['Pending', 'Approved'],
    { value: 'Pending' },
    '   ',
  ]) {
    assert.equal(
      adminCategoryStatusQuerySchema.safeParse({ status }).success,
      false,
    );
  }
});
