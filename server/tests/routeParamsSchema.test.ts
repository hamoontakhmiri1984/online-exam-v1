import test from 'node:test';
import assert from 'node:assert/strict';

import { routeIdSchema } from '../src/validation/routeParamsSchema';

test('route id schema accepts and trims bounded identifiers', () => {
  assert.equal(routeIdSchema.parse(' user_123 '), 'user_123');
  assert.equal(routeIdSchema.parse('a'.repeat(128)), 'a'.repeat(128));
});

test('route id schema rejects missing, empty, non-string and oversized identifiers', () => {
  for (const value of [
    undefined,
    '',
    '   ',
    ['user_123'],
    { id: 'user_123' },
    'a'.repeat(129),
  ]) {
    assert.equal(routeIdSchema.safeParse(value).success, false);
  }
});
