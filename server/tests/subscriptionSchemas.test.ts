import test from 'node:test';
import assert from 'node:assert/strict';

import { assignPlanSchema } from '../src/validation/subscriptionSchemas';

test('manual plan assignment accepts a bounded instructor ID', () => {
  assert.deepEqual(
    assignPlanSchema.parse({
      instructorId: ' instructor-1 ',
      planId: 'gold',
    }),
    { instructorId: 'instructor-1', planId: 'gold' },
  );
});

test('manual plan assignment rejects missing, blank and oversized instructor IDs', () => {
  for (const instructorId of [undefined, '', '   ', 'x'.repeat(129)]) {
    assert.equal(
      assignPlanSchema.safeParse({ instructorId, planId: 'gold' }).success,
      false,
    );
  }
});
