import type { Role } from '../../lib/jwt';

export function dashboardExamWhere(role: Role, userId: string) {
  if (role === 'SuperAdmin') return {};
  if (role === 'Instructor') return { instructorId: userId };

  return {
    status: 'Published' as const,
    groups: {
      some: {
        approvalStatus: 'Approved' as const,
        students: { some: { id: userId } },
      },
    },
  };
}

export function dashboardAttemptWhere(
  role: Role,
  userId: string,
  examIds: string[],
) {
  return {
    examId: { in: examIds },
    finishedAt: { not: null },
    ...(role === 'Student' ? { studentId: userId } : {}),
  };
}

export function serializeDashboardAttempt(attempt: {
  id: string;
  examId: string;
  studentId: string;
  correctCount: number;
  totalQuestions: number;
  startedAt: Date;
  finishedAt: Date | null;
  expiresAt: Date;
  endedByTimeout: boolean;
}) {
  if (!attempt.finishedAt) {
    throw new Error('Dashboard attempts must be finished');
  }

  return {
    id: attempt.id,
    examId: attempt.examId,
    studentId: attempt.studentId,
    correctCount: attempt.correctCount,
    totalQuestions: attempt.totalQuestions,
    startedAt: attempt.startedAt.toISOString(),
    finishedAt: attempt.finishedAt.toISOString(),
    expiresAt: attempt.expiresAt.toISOString(),
    endedByTimeout: attempt.endedByTimeout,
  };
}
