import test from 'node:test';
import assert from 'node:assert/strict';

import { markAllReadSchema } from '../src/validation/notificationSchemas';

test('bulk notification read accepts bounded, normalized IDs', () => {
  const ids = [' notification_1 ', 'notification_2'];
  assert.deepEqual(markAllReadSchema.parse({ ids }), {
    ids: ['notification_1', 'notification_2'],
  });

  const maximumSize = markAllReadSchema.safeParse({
    ids: Array.from({ length: 1000 }, (_, i) => `n${i}`),
  });
  assert.equal(maximumSize.success, true);
});

test('bulk notification read rejects empty, malformed and oversized ID lists', () => {
  for (const input of [
    {},
    { ids: [] },
    { ids: ['   '] },
    { ids: ['x'.repeat(129)] },
    { ids: ['notification_1', 2] },
    { ids: Array.from({ length: 1001 }, (_, i) => `n${i}`) },
  ]) {
    assert.equal(markAllReadSchema.safeParse(input).success, false);
  }
});
