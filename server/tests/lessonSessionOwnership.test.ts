shell: /usr/bin/bash -e {0}
env:
  NODE_ENV: test
  REQUIRE_SERVICES: 1
  DATABASE_URL: ***localhost:5432/examdb
  REDIS_URL: redis://localhost:6379
  JWT_ACCESS_SECRET: ci-only-dummy-access-secret-not-real-1234567890
  JWT_REFRESH_SECRET: ci-only-dummy-refresh-secret-not-real-1234567890
  GOOGLE_CLIENT_ID: ci-placeholder-google-client-id
##[endgroup]
server/tests/lessonSessionOwnership.test.ts 54ms
import test from 'node:test';
import assert from 'node:assert/strict';

import { instructorOwnsAllSessionGroups } from '../src/routes/lessonSessions/lessonSessions.access';

test('instructor may mutate a lesson when every linked group is owned', () => {
  const owned = new Set(['group-a', 'group-b']);
  assert.equal(
    instructorOwnsAllSessionGroups(['group-a', 'group-b'], owned),
    true,
  );
});

test('instructor cannot mutate a lesson shared with another instructor', () => {
  const owned = new Set(['group-a']);
  assert.equal(
    instructorOwnsAllSessionGroups(['group-a', 'group-b'], owned),
    false,
  );
});

test('empty group list never grants instructor mutation access', () => {
  assert.equal(instructorOwnsAllSessionGroups([], new Set()), false);
});
