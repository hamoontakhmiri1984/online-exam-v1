import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/lib/apiClient';
import { createAppQueryClient } from '../src/lib/queryClient';
import { queryKeys } from '../src/lib/queryKeys';

test('query client caches briefly and retries only transient failures once', () => {
  const client = createAppQueryClient();
  const queries = client.getDefaultOptions().queries;
  assert.equal(queries?.staleTime, 30_000);
  assert.equal(queries?.gcTime, 5 * 60_000);
  assert.equal(queries?.refetchOnWindowFocus, true);
  assert.equal(queries?.refetchOnReconnect, true);
  assert.equal(client.getDefaultOptions().mutations?.retry, false);

  assert.equal(typeof queries?.retry, 'function');
  if (typeof queries?.retry !== 'function') {
    throw new Error('Expected query retry policy to be a function');
  }
  assert.equal(queries.retry(0, new ApiError(400, 'invalid')), false);
  assert.equal(queries.retry(0, new ApiError(401, 'unauthorized')), false);
  assert.equal(queries.retry(0, new ApiError(429, 'rate limited')), false);
  assert.equal(queries.retry(0, new ApiError(503, 'unavailable')), true);
  assert.equal(queries.retry(1, new ApiError(503, 'unavailable')), false);
  assert.equal(queries.retry(0, new TypeError('network down')), true);
  assert.equal(queries.retry(1, new TypeError('network down')), false);

  client.clear();
});

test('group query keys separate shared instructor data from user-scoped students', () => {
  assert.deepEqual(queryKeys.groups.approvedInstructors, [
    'groups',
    'approved-instructors',
  ]);
  assert.deepEqual(queryKeys.groups.students('user-a'), [
    'groups',
    'students',
    'user-a',
  ]);
  assert.notDeepEqual(
    queryKeys.groups.students('user-a'),
    queryKeys.groups.students('user-b'),
  );
});
