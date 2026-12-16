import test from 'node:test';
import assert from 'node:assert/strict';

import {
  supportPageQuerySchema,
  supportTicketInputSchema,
} from '../src/validation/supportSchemas';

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

const invalidRelatedUserIds = ['', '   ', 'x'.repeat(129), ['student-1']];

test('support ticket rejects blank and oversized related-user IDs', () => {
  for (const value of invalidRelatedUserIds) {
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

test(
  'support ticket pagination accepts only bounded integer query strings',
  () => {
    assert.equal(supportPageQuerySchema.parse({}).page, 0);
    assert.equal(supportPageQuerySchema.parse({ page: '' }).page, 0);
    assert.equal(
      supportPageQuerySchema.parse({ page: '10000' }).page,
      10000,
    );

    for (const page of [
      ['2'],
      {},
      '1.5',
      '-1',
      '10001',
      ' 2',
      'abc',
    ]) {
      assert.equal(
        supportPageQuerySchema.safeParse({ page }).success,
        false,
      );
    }
  },
);
