import test from 'node:test';
import assert from 'node:assert/strict';

import {
  dashboardAttemptWhere,
  dashboardExamWhere,
  serializeDashboardAttempt,
} from '../src/routes/exams/dashboardAttempts.service';

test(
  'instructors only receive attempts for their own exams',
  () => {
  assert.deepEqual(dashboardExamWhere('Instructor', 'teacher-1'), {
    instructorId: 'teacher-1',
  });
  assert.deepEqual(
    dashboardAttemptWhere('Instructor', 'teacher-1', ['exam-1', 'exam-2']),
    {
      examId: { in: ['exam-1', 'exam-2'] },
      finishedAt: { not: null },
    },
  );
});

test(
  'students only receive finished attempts for published exams in approved groups',
  () => {
  assert.deepEqual(dashboardExamWhere('Student', 'student-1'), {
    status: 'Published',
    groups: {
      some: {
        approvalStatus: 'Approved',
        students: { some: { id: 'student-1' } },
      },
    },
  });
  assert.deepEqual(
    dashboardAttemptWhere('Student', 'student-1', ['exam-1']),
    {
      examId: { in: ['exam-1'] },
      finishedAt: { not: null },
      studentId: 'student-1',
    },
  );
});

test(
  'superadmin scope remains unrestricted but attempt payload is minimal',
  () => {
  assert.deepEqual(dashboardExamWhere('SuperAdmin', 'admin-1'), {});
  const payload = serializeDashboardAttempt({
    id: 'attempt-1',
    examId: 'exam-1',
    studentId: 'student-1',
    correctCount: 8,
    totalQuestions: 10,
    startedAt: new Date('2026-01-01T10:00:00.000Z'),
    finishedAt: new Date('2026-01-01T10:30:00.000Z'),
    expiresAt: new Date('2026-01-01T10:40:00.000Z'),
    endedByTimeout: false,
  });

  assert.deepEqual(payload, {
    id: 'attempt-1',
    examId: 'exam-1',
    studentId: 'student-1',
    correctCount: 8,
    totalQuestions: 10,
    startedAt: '2026-01-01T10:00:00.000Z',
    finishedAt: '2026-01-01T10:30:00.000Z',
    expiresAt: '2026-01-01T10:40:00.000Z',
    endedByTimeout: false,
  });
  assert.equal('answers' in payload, false);
  assert.equal('answersRevision' in payload, false);
});

test(
  'unfinished attempts are rejected by the dashboard serializer',
  () => {
  assert.throws(
    () =>
      serializeDashboardAttempt({
        id: 'attempt-1',
        examId: 'exam-1',
        studentId: 'student-1',
        correctCount: 0,
        totalQuestions: 10,
        startedAt: new Date('2026-01-01T10:00:00.000Z'),
        finishedAt: null,
        expiresAt: new Date('2026-01-01T10:40:00.000Z'),
        endedByTimeout: false,
      }),
    /must be finished/,
  );
});
