import test from 'node:test';
import assert from 'node:assert/strict';

import {
  instructorOwnsAllSessionGroups,
} from '../src/routes/lessonSessions/lessonSessions.access';

test(
  'instructor may mutate a lesson when every linked group is owned',
  () => {
    const owned = new Set(['group-a', 'group-b']);
    assert.equal(
      instructorOwnsAllSessionGroups(['group-a', 'group-b'], owned),
      true,
    );
  },
);

test(
  'instructor cannot mutate a lesson shared with another instructor',
  () => {
    const owned = new Set(['group-a']);
    assert.equal(
      instructorOwnsAllSessionGroups(['group-a', 'group-b'], owned),
      false,
    );
  },
);

test(
  'empty group list never grants instructor mutation access',
  () => {
    assert.equal(instructorOwnsAllSessionGroups([], new Set()), false);
  },
);
