import type { Role } from '../../lib/jwt';

export type DashboardMonthlyAggregate = {
  month: Date;
  averageScore: number | null;
  attemptCount: number;
  scoreCount?: number;
};

export type DashboardParticipantAggregate = {
  examId: string;
  participants: number;
};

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

// Only small aggregates leave the database; answers and individual attempts
// never do.
export function serializeDashboardSummary(
  participants: DashboardParticipantAggregate[],
  monthlyRows: DashboardMonthlyAggregate[],
) {
  const monthlyProgress = monthlyRows.map((row) => ({
    month: row.month.toISOString(),
    averageScore: Math.round(Number(row.averageScore ?? 0)),
    attemptCount: row.attemptCount,
  }));

  const completedAttemptCount = monthlyRows.reduce(
    (total, row) => total + row.attemptCount,
    0,
  );
  const scoreCount = monthlyRows.reduce(
    (total, row) => total + (row.scoreCount ?? row.attemptCount),
    0,
  );
  const weightedScore = monthlyRows.reduce(
    (total, row) =>
      total +
      Number(row.averageScore ?? 0) * (row.scoreCount ?? row.attemptCount),
    0,
  );

  return {
    completedAttemptCount,
    averageScorePercent:
      scoreCount > 0 ? Math.round(weightedScore / scoreCount) : 0,
    participantsByExam: participants.map((row) => ({
      examId: row.examId,
      participants: row.participants,
    })),
    monthlyProgress: monthlyProgress.map(({ month, averageScore }) => ({
      month,
      averageScore,
    })),
  };
}

export function emptyDashboardSummary() {
  return {
    completedAttemptCount: 0,
    averageScorePercent: 0,
    participantsByExam: [] as { examId: string; participants: number }[],
    monthlyProgress: [] as { month: string; averageScore: number }[],
  };
}
