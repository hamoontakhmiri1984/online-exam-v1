import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assignPlanSchema,
  paymentCallbackQuerySchema,
} from '../src/validation/subscriptionSchemas';

test('manual plan assignment accepts a bounded instructor ID', () => {
  assert.deepEqual(
    assignPlanSchema.parse({
      instructorId: ' instructor-1 ',
      planId: 'gold',
    }),
    { instructorId: 'instructor-1', planId: 'gold' },
  );
});

test('manual plan assignment rejects invalid instructor IDs', () => {
  for (const instructorId of [undefined, '', '   ', 'x'.repeat(129)]) {
    assert.equal(
      assignPlanSchema.safeParse({ instructorId, planId: 'gold' }).success,
      false,
    );
  }
});


test('payment callback accepts bounded scalar provider parameters', () => {
  assert.deepEqual(
    paymentCallbackQuerySchema.parse({
      Authority: 'A'.repeat(36),
      Status: 'OK',
    }),
    { Authority: 'A'.repeat(36), Status: 'OK' },
  );
  assert.deepEqual(paymentCallbackQuerySchema.parse({}), {
    Authority: '',
    Status: '',
  });
});

test('payment callback rejects non-scalar and oversized parameters', () => {
  for (const query of [
    { Authority: ['A', 'B'] },
    { Authority: { value: 'A' } },
    { Authority: 'A'.repeat(129) },
    { Status: ['OK', 'NOK'] },
    { Status: 'X'.repeat(17) },
  ]) {
    assert.equal(paymentCallbackQuerySchema.safeParse(query).success, false);
  }
});
