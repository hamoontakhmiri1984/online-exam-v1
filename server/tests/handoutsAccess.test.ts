import test from 'node:test';
import assert from 'node:assert/strict';

import {
  filterApprovedStudentGroups,
  studentCanSeeHandout,
  studentVisibilityWhere,
} from '../src/routes/handouts/handouts.service';

const handout = {
  id: 'handout-1',
  title: 'Private handout',
  description: null,
  category: 'Math',
  groupId: 'pending-group',
  instructorId: 'teacher-pending',
  fileName: 'lesson.pdf',
  fileUrl: 'lesson-1.pdf',
  fileSize: 128,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

test('only approved memberships contribute to handout visibility', () => {
  const groups = filterApprovedStudentGroups([
    {
      id: 'approved-group',
      category: 'Math',
      instructorId: 'teacher-approved',
      approvalStatus: 'Approved',
    },
    {
      id: 'pending-group',
      category: 'Math',
      instructorId: 'teacher-pending',
      approvalStatus: 'Pending',
    },
    {
      id: 'rejected-group',
      category: 'Science',
      instructorId: 'teacher-rejected',
      approvalStatus: 'Rejected',
    },
  ]);

  assert.deepEqual(groups, [
    {
      id: 'approved-group',
      category: 'Math',
      instructorId: 'teacher-approved',
    },
  ]);

  assert.deepEqual(studentVisibilityWhere(groups), {
    OR: [
      { groupId: { in: ['approved-group'] } },
      {
        groupId: null,
        OR: [{ category: 'Math', instructorId: 'teacher-approved' }],
      },
    ],
  });
});

test('pending or rejected membership cannot authorize group or category handouts', () => {
  const groups = filterApprovedStudentGroups([
    {
      id: 'pending-group',
      category: 'Math',
      instructorId: 'teacher-pending',
      approvalStatus: 'Pending',
    },
    {
      id: 'rejected-group',
      category: 'Science',
      instructorId: 'teacher-rejected',
      approvalStatus: 'Rejected',
    },
  ]);

  assert.equal(studentCanSeeHandout(handout, groups), false);
  assert.equal(
    studentCanSeeHandout({ ...handout, groupId: null }, groups),
    false,
  );
  assert.deepEqual(studentVisibilityWhere(groups), { id: 'never-matches' });
});

test('approved membership still grants access to its group and category handouts', () => {
  const groups = filterApprovedStudentGroups([
    {
      id: 'approved-group',
      category: 'Math',
      instructorId: 'teacher-approved',
      approvalStatus: 'Approved',
    },
  ]);

  assert.equal(
    studentCanSeeHandout({ ...handout, groupId: 'approved-group' }, groups),
    true,
  );
  assert.equal(
    studentCanSeeHandout(
      { ...handout, groupId: null, instructorId: 'teacher-approved' },
      groups,
    ),
    true,
  );
});
