import { prisma } from './prisma';
import type { Role } from './jwt';
import type {
  AttemptResultPolicy,
  MultiAnswerScoring,
  Prisma,
} from '@prisma/client';

export const examInclude = {
  groups: { select: { id: true } },
  _count: { select: { attempts: true } },
} as const;

export type AccessibleExam = {
  id: string;
  title: string;
  category: string;
  scheduledAt: Date;
  durationMinutes: number;
  allowReview: boolean;
  multiAnswerScoring: MultiAnswerScoring;
  negativeMarkingPenalty: Prisma.Decimal;
  maxAttempts: number;
  attemptResultPolicy: AttemptResultPolicy;
  status: 'Draft' | 'Published';
  instructorId: string;
  questionsRevision: number;
  groups: { id: string }[];
  _count: { attempts: number };
};

export async function loadAccessibleExam(
  examId: string,
  userId: string,
  role: Role,
): Promise<{ exam: AccessibleExam | null; allowed: boolean }> {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: examInclude,
  });
  if (!exam) return { exam: null, allowed: false };

  if (role === 'SuperAdmin') return { exam, allowed: true };

  const groupIds = exam.groups.map((g) => g.id);

  if (role === 'Instructor') {
    return { exam, allowed: exam.instructorId === userId };
  }

  if (exam.status !== 'Published') return { exam, allowed: false };

  const isMember = await prisma.group.count({
    where: {
      id: { in: groupIds },
      approvalStatus: 'Approved',
      students: { some: { id: userId } },
    },
  });
  if (isMember > 0) return { exam, allowed: true };

  const hasAttempt = await prisma.examAttemptRun.count({
    where: { examId: exam.id, studentId: userId },
  });
  return { exam, allowed: hasAttempt > 0 };
}

// A narrow projection for high-frequency attempt routes. Avoid loading every
// attempt count or unrelated exam-group IDs on each autosave/event request.
const attemptExamSelect = {
  id: true,
  scheduledAt: true,
  durationMinutes: true,
  allowReview: true,
  multiAnswerScoring: true,
  negativeMarkingPenalty: true,
  status: true,
  instructorId: true,
  questionsRevision: true,
} satisfies Prisma.ExamSelect;

type AttemptAccessibleExam = Prisma.ExamGetPayload<{
  select: typeof attemptExamSelect;
}>;

/**
 * Check attempt-route access using only the fields those handlers need.
 * Student membership and prior-attempt access are evaluated by bounded
 * relation selections; no count aggregation or stale Redis authorization
 * cache is involved.
 */
export async function loadAccessibleExamForAttempt(
  examId: string,
  userId: string,
  role: Role,
): Promise<{ exam: AttemptAccessibleExam | null; allowed: boolean }> {
  if (role !== 'Student') {
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      select: attemptExamSelect,
    });
    if (!exam) return { exam: null, allowed: false };
    if (role === 'SuperAdmin') return { exam, allowed: true };
    return { exam, allowed: exam.instructorId === userId };
  }

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: {
      ...attemptExamSelect,
      groups: {
        where: {
          approvalStatus: 'Approved',
          students: { some: { id: userId } },
        },
        select: { id: true },
        take: 1,
      },
      attemptRuns: {
        where: { studentId: userId },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!exam) return { exam: null, allowed: false };

  const { groups, attemptRuns, ...details } = exam;
  return {
    exam: details,
    allowed:
      details.status === 'Published' &&
      (groups.length > 0 || attemptRuns.length > 0),
  };
}

// Recheck membership after locking the exam to avoid stale group assignments.
export async function isStudentInExamGroups(
  db: Prisma.TransactionClient,
  examId: string,
  studentId: string,
): Promise<boolean> {
  const count = await db.group.count({
    where: {
      approvalStatus: 'Approved',
      exams: { some: { id: examId } },
      students: { some: { id: studentId } },
    },
  });
  return count > 0;
}
