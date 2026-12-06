import test from 'node:test';
import assert from 'node:assert/strict';

import {
  dashboardAttemptWhere,
  dashboardExamWhere,
  emptyDashboardSummary,
  serializeDashboardSummary,
} from '../src/routes/exams/dashboardAttempts.service';

test('instructors only receive attempt aggregates for their own exams', () => {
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

test('students only receive finished-attempt aggregates for published approved groups', () => {
  assert.deepEqual(dashboardExamWhere('Student', 'student-1'), {
    status: 'Published',
    groups: {
      some: {
        approvalStatus: 'Approved',
        students: { some: { id: 'student-1' } },
      },
    },
  });
  assert.deepEqual(dashboardAttemptWhere('Student', 'student-1', ['exam-1']), {
    examId: { in: ['exam-1'] },
    finishedAt: { not: null },
    studentId: 'student-1',
  });
});

test('summary aggregates preserve total, weighted average, and participant counts', () => {
  const summary = serializeDashboardSummary(
    [
      { examId: 'exam-1', participants: 4 },
      { examId: 'exam-2', participants: 2 },
    ],
    [
      {
        month: new Date('2026-01-01T00:00:00.000Z'),
        averageScore: 80.5,
        attemptCount: 2,
      },
      {
        month: new Date('2026-02-01T00:00:00.000Z'),
        averageScore: 60,
        attemptCount: 4,
      },
    ],
  );

  assert.deepEqual(summary, {
    completedAttemptCount: 6,
    averageScorePercent: 67,
    participantsByExam: [
      { examId: 'exam-1', participants: 4 },
      { examId: 'exam-2', participants: 2 },
    ],
    monthlyProgress: [
      { month: '2026-01-01T00:00:00.000Z', averageScore: 81 },
      { month: '2026-02-01T00:00:00.000Z', averageScore: 60 },
    ],
  });
});

test('empty scope returns empty summary without leaking per-attempt data', () => {
  assert.deepEqual(emptyDashboardSummary(), {
    completedAttemptCount: 0,
    averageScorePercent: 0,
    participantsByExam: [],
    monthlyProgress: [],
  });
});
##[group]Run npm run lint -w server && npm run format:check -w server
[36;1mnpm run lint -w server && npm run format:check -w server[0m
shell: /usr/bin/bash -e {0}
env:
  NODE_ENV: test
  REQUIRE_SERVICES: 1
  DATABASE_URL: ***localhost:5432/examdb
  REDIS_URL: redis://localhost:6379
  JWT_ACCESS_SECRET: ci-only-dummy-access-secret-not-real-1234567890
  JWT_REFRESH_SECRET: ci-only-dummy-refresh-secret-not-real-1234567890
  GOOGLE_CLIENT_ID: ci-placeholder-google-client-id
