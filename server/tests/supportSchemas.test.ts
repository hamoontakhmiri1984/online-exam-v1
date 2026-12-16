import test from 'node:test';
import assert from 'node:assert/strict';

import { supportTicketInputSchema } from '../src/validation/supportSchemas';

const ticket = {
  subject: 'مشکل آزمون',
  category: 'Exams',
  body: 'در آزمون با خطا مواجه شدم.',
};

test('support ticket IDs are trimmed and normalized', () => {
  const parsed = supportTicketInputSchema.parse({
    ...ticket,
    assignedInstructorId: ' instructor-1 ',
    studentId: ' student-1 ',
  });

  assert.equal(parsed.assignedInstructorId, 'instructor-1');
  assert.equal(parsed.studentId, 'student-1');
});

test('support ticket rejects blank and oversized related-user IDs', () => {
  for (const value of ['', '   ', 'x'.repeat(129), ['student-1']]) {
    assert.equal(
      supportTicketInputSchema.safeParse({
        ...ticket,
        assignedInstructorId: value,
      }).success,
      false,
    );
    assert.equal(
      supportTicketInputSchema.safeParse({
        ...ticket,
        studentId: value,
      }).success,
      false,
    );
  }
});
