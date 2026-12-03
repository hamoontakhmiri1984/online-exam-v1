import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { getPlan, type PlanId } from './plans';
import { getCurrentSubscription, isSubscriptionExpired } from './subscriptions';
import { lockInstructorForUpdate } from './instructorLock';
import { AppError } from './errors';

export type QuotaDb = Prisma.TransactionClient;

export type UsageSummary = {
  groups: number;
  activeExams: number;
  questions: number;
  handouts: number;
};

export async function getInstructorUsage(
  instructorId: string,
  db: QuotaDb = prisma,
): Promise<UsageSummary> {
  const now = new Date();
  const [groups, activeExamRows, questions, handouts] = await Promise.all([
    db.group.count({ where: { instructorId } }),
    db.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) AS count
      FROM "exams"
      WHERE "instructorId" = ${instructorId}
        AND (
          "scheduledAt" + ("durationMinutes" * INTERVAL '1 minute')
        ) > ${now}
    `,
    (async () => {
      const [bankCount, localExamQuestionCount] = await Promise.all([
        db.question.count({ where: { bank: { instructorId } } }),
        db.examQuestion.count({
          where: {
            questionId: null,
            exam: { instructorId },
          },
        }),
      ]);
      return bankCount + localExamQuestionCount;
    })(),
    db.handout.count({ where: { instructorId } }),
  ]);

  return {
    groups,
    activeExams: Number(activeExamRows[0]?.count ?? 0),
    questions,
    handouts,
  };
}

export type LimitCheck =
  | { allowed: true }
  | { allowed: false; reason: 'plan_expired' | 'limit_reached' };

export type RemainingQuota =
  | { limited: false }
  | {
      limited: true;
      expired: boolean;
      limit: number;
      used: number;
      remaining: number;
    };

async function getRemainingQuota(
  instructorId: string,
  getLimit: (planId: PlanId) => number | null,
  getUsed: (usage: UsageSummary) => number,
): Promise<RemainingQuota> {
  const sub = await getCurrentSubscription(instructorId);
  const limit = getLimit(sub.planId);
  const expired = isSubscriptionExpired(sub);

  if (limit === null && !expired) return { limited: false };

  const usage = await getInstructorUsage(instructorId);
  const used = getUsed(usage);
  const effectiveLimit = limit ?? 0;

  return {
    limited: true,
    expired,
    limit: effectiveLimit,
    used,
    remaining: expired ? 0 : Math.max(0, effectiveLimit - used),
  };
}

async function checkLimit(
  instructorId: string,
  getLimit: (planId: PlanId) => number | null,
  getUsed: (usage: UsageSummary) => number,
): Promise<LimitCheck> {
  const quota = await getRemainingQuota(instructorId, getLimit, getUsed);
  if (!quota.limited) return { allowed: true };
  if (quota.expired) return { allowed: false, reason: 'plan_expired' };
  return quota.remaining > 0
    ? { allowed: true }
    : { allowed: false, reason: 'limit_reached' };
}

async function checkLimitForCount(
  instructorId: string,
  count: number,
  getLimit: (planId: PlanId) => number | null,
  getUsed: (usage: UsageSummary) => number,
): Promise<LimitCheck> {
  const quota = await getRemainingQuota(instructorId, getLimit, getUsed);
  if (!quota.limited) return { allowed: true };
  if (quota.expired) return { allowed: false, reason: 'plan_expired' };
  return quota.remaining >= count
    ? { allowed: true }
    : { allowed: false, reason: 'limit_reached' };
}

export type QuotaKind = 'groups' | 'activeExams' | 'questions' | 'handouts';

const QUOTA_LIMIT: Record<QuotaKind, (planId: PlanId) => number | null> = {
  groups: (p) => getPlan(p).maxGroups,
  activeExams: (p) => getPlan(p).maxActiveExams,
  questions: (p) => getPlan(p).maxQuestions,
  handouts: (p) => getPlan(p).maxHandouts,
};

const QUOTA_USED: Record<QuotaKind, (usage: UsageSummary) => number> = {
  groups: (u) => u.groups,
  activeExams: (u) => u.activeExams,
  questions: (u) => u.questions,
  handouts: (u) => u.handouts,
};

function planLimitError(reason: 'plan_expired' | 'limit_reached') {
  return new AppError(403, 'محدودیت پلن', { reason });
}

async function enforceQuotaInTx(
  tx: QuotaDb,
  instructorId: string,
  kind: QuotaKind,
  count: number,
): Promise<void> {
  // Lock first, then read the subscription in this same transaction. Reading
  // the plan before the lock can authorize a write using a stale tier when a
  // payment callback or admin change commits between the read and the write.
  await lockInstructorForUpdate(tx, instructorId);

  let subscription = await tx.subscription.findFirst({
    where: { instructorId },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
  });
  if (!subscription) {
    subscription = await tx.subscription.create({
      data: {
        instructorId,
        planId: 'free',
        startDate: new Date(),
        endDate: null,
      },
    });
  }

  if (isSubscriptionExpired(subscription)) {
    throw planLimitError('plan_expired');
  }

  const limit = QUOTA_LIMIT[kind](subscription.planId);
  if (limit === null) return;

  const used = QUOTA_USED[kind](await getInstructorUsage(instructorId, tx));
  if (limit - used < count) throw planLimitError('limit_reached');
}

export async function prepareQuotaGuard(
  instructorId: string,
  kind: QuotaKind,
  count = 1,
): Promise<(tx: QuotaDb) => Promise<void>> {
  return (tx) => enforceQuotaInTx(tx, instructorId, kind, count);
}

const QUOTA_TX_TIMEOUT_MS = 15_000;

export async function withQuotaLock<T>(
  instructorId: string,
  kind: QuotaKind,
  count: number,
  run: (db: QuotaDb) => Promise<T>,
  opts: { timeoutMs?: number; requireTransaction?: boolean } = {},
): Promise<T> {
  // Instructor writes always run under the instructor row lock, including
  // unlimited plans, so concurrent downgrades cannot race unguarded writes.
  return prisma.$transaction(
    async (tx) => {
      await enforceQuotaInTx(tx, instructorId, kind, count);
      return run(tx);
    },
    { timeout: opts.timeoutMs ?? QUOTA_TX_TIMEOUT_MS },
  );
}

export async function withQuotaForRole<T>(
  role: string,
  instructorId: string,
  kind: QuotaKind,
  count: number,
  run: (db: QuotaDb) => Promise<T>,
  opts: { timeoutMs?: number; requireTransaction?: boolean } = {},
): Promise<T> {
  if (role === 'Instructor') {
    return withQuotaLock(instructorId, kind, count, run, opts);
  }
  return prisma.$transaction((tx) => run(tx), {
    timeout: opts.timeoutMs ?? QUOTA_TX_TIMEOUT_MS,
  });
}

export const quotaCheckers = {
  groups: (instructorId: string) =>
    checkLimit(
      instructorId,
      (p) => getPlan(p).maxGroups,
      (u) => u.groups,
    ),
  activeExams: (instructorId: string) =>
    checkLimit(
      instructorId,
      (p) => getPlan(p).maxActiveExams,
      (u) => u.activeExams,
    ),
  questions: (instructorId: string, count = 1) =>
    checkLimitForCount(
      instructorId,
      count,
      (p) => getPlan(p).maxQuestions,
      (u) => u.questions,
    ),
  handouts: (instructorId: string, count = 1) =>
    checkLimitForCount(
      instructorId,
      count,
      (p) => getPlan(p).maxHandouts,
      (u) => u.handouts,
    ),
};

export const remainingQuota = {
  groups: (instructorId: string) =>
    getRemainingQuota(
      instructorId,
      (p) => getPlan(p).maxGroups,
      (u) => u.groups,
    ),
  activeExams: (instructorId: string) =>
    getRemainingQuota(
      instructorId,
      (p) => getPlan(p).maxActiveExams,
      (u) => u.activeExams,
    ),
  questions: (instructorId: string) =>
    getRemainingQuota(
      instructorId,
      (p) => getPlan(p).maxQuestions,
      (u) => u.questions,
    ),
  handouts: (instructorId: string) =>
    getRemainingQuota(
      instructorId,
      (p) => getPlan(p).maxHandouts,
      (u) => u.handouts,
    ),
};
