import test from 'node:test';
import assert from 'node:assert/strict';

import { collectApprovedHandoutRecipients } from '../src/routes/handouts/handouts.notifications';

test('only approved groups contribute handout notification recipients', () => {
  const recipients = collectApprovedHandoutRecipients([
    {
      approvalStatus: 'Approved',
      students: [{ id: 'student-a' }, { id: 'student-b' }],
    },
    {
      approvalStatus: 'Pending',
      students: [{ id: 'student-c' }, { id: 'student-a' }],
    },
    {
      approvalStatus: 'Rejected',
      students: [{ id: 'student-d' }],
    },
    {
      approvalStatus: 'Approved',
      students: [{ id: 'student-b' }, { id: 'student-e' }],
    },
  ]);

  assert.deepEqual(recipients, ['student-a', 'student-b', 'student-e']);
});

test('no approved groups means no notifications are sent', () => {
  assert.deepEqual(
    collectApprovedHandoutRecipients([
      {
        approvalStatus: 'Pending',
        students: [{ id: 'student-a' }],
      },
      {
        approvalStatus: 'Rejected',
        students: [{ id: 'student-b' }],
      },
    ]),
    [],
  );
});
