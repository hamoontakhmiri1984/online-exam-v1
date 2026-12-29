import { selectPlan } from '../src/lib/subscriptions';
// تست یکپارچه‌ی تسویه‌ی هم‌زمان پرداخت روی *Postgres واقعی*.
// اجرا: `docker compose up -d postgres redis` + `npx prisma migrate deploy` و بعد
// `npm test`. اگه دیتابیس در دسترس نباشه تست‌ها skip می‌شن (مثل تست نشست).
//
// زرین‌پال با جایگزین‌کردنِ global fetch شبیه‌سازی می‌شه؛ هیچ درخواستِ واقعی
// به بیرون نمی‌ره.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';

import { prisma } from '../src/lib/prisma';
import { redis } from '../src/lib/redis';
import { handlePaymentCallback, refundPayment } from '../src/lib/payments';
import { unavailable } from './helpers/serviceGuard';

const DAY_MS = 24 * 60 * 60 * 1000;
const GOLD_DAYS = 30;

let dbAvailable = false;
const realFetch = globalThis.fetch;

before(async () => {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('db timeout')), 3000);
      }),
    ]);
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  } finally {
    clearTimeout(timer);
  }

  // verify زرین‌پال: همیشه «تایید شد» (کد ۱۰۰) با ref_id ثابت
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ data: { code: 100, ref_id: 12345 }, errors: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as typeof fetch;
});

after(async () => {
  globalThis.fetch = realFetch;
  await prisma.$disconnect().catch(() => undefined);
  await redis.disconnect().catch(() => undefined);
});

async function createInstructorWithPendingGold(paymentCount: number) {
  const suffix = crypto.randomUUID();
  const instructor = await prisma.user.create({
    data: { email: `pay-test-${suffix}@example.test`, role: 'Instructor' },
  });
  const authorities = Array.from(
    { length: paymentCount },
    (_, i) => `TEST-${suffix}-${i}`,
  );
  for (const authority of authorities) {
    await prisma.payment.create({
      data: {
        instructorId: instructor.id,
        planId: 'gold',
        amount: 99000,
        authority,
        status: 'Pending',
      },
    });
  }
  return { instructor, authorities };
}

async function cleanup(instructorId: string, notificationAuthority?: string) {
  if (notificationAuthority) {
    await prisma.notification.deleteMany({
      where: { title: { contains: notificationAuthority } },
    });
  }
  await prisma.payment.deleteMany({ where: { instructorId } });
  await prisma.subscription.deleteMany({ where: { instructorId } });
  await prisma.user
    .delete({ where: { id: instructorId } })
    .catch(() => undefined);
}

test('انتخاب تکراری و هم‌زمان پلن رایگان فقط یک اشتراک ایجاد می‌کند', async (t) => {
  if (!dbAvailable) return unavailable(t, 'Postgres در دسترس نیست');
  const suffix = crypto.randomUUID();
  const instructor = await prisma.user.create({
    data: { email: `free-plan-${suffix}@example.test`, role: 'Instructor' },
  });

  try {
    const results = await Promise.all([
      selectPlan(instructor.id, 'free'),
      selectPlan(instructor.id, 'free'),
    ]);

    assert.equal(results[0].id, results[1].id);
    assert.equal(
      await prisma.subscription.count({
        where: { instructorId: instructor.id },
      }),
      1,
    );
    await assert.rejects(selectPlan(instructor.id, 'gold'));
  } finally {
    await cleanup(instructor.id);
  }
});

test('browser callback status cannot override provider verification', async (t) => {
  if (!dbAvailable) return unavailable(t, 'Postgres unavailable');
  const { instructor, authorities } = await createInstructorWithPendingGold(1);
  try {
    const [authority] = authorities;
    assert.equal(
      await handlePaymentCallback({ authority, status: 'NOK' }),
      'success',
    );
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { authority },
    });
    assert.equal(payment.status, 'Success');
    assert.equal(payment.refId, 12345);
    assert.equal(
      await prisma.subscription.count({
        where: { instructorId: instructor.id },
      }),
      1,
    );
  } finally {
    await cleanup(instructor.id);
  }
});

test('دو پرداختِ هم‌زمانِ یه مدرس برای یه پلن: هر دو ماه حساب می‌شن (۶۰ روز)', async (t) => {
  if (!dbAvailable) return unavailable(t, 'Postgres در دسترس نیست');
  const { instructor, authorities } = await createInstructorWithPendingGold(2);
  try {
    const startedAt = Date.now();
    const results = await Promise.all(
      authorities.map((authority) =>
        handlePaymentCallback({ authority, status: 'OK' }),
      ),
    );
    assert.deepEqual(results, ['success', 'success']);

    const subs = await prisma.subscription.findMany({
      where: { instructorId: instructor.id },
      orderBy: { endDate: 'desc' },
    });
    assert.equal(subs.length, 2);

    // بدون قفل هر دو از «الان» شروع می‌کردن و بیشینه‌ی endDate فقط ~۳۰ روز بود
    const latestEnd = subs[0].endDate!.getTime();
    const expected = startedAt + 2 * GOLD_DAYS * DAY_MS;
    assert.ok(
      Math.abs(latestEnd - expected) < 60_000,
      `endDate delta: ${(latestEnd - startedAt) / DAY_MS} days`,
    );
  } finally {
    await cleanup(instructor.id);
  }
});

test(
  'پرداخت تأییدشده برای پلن پایین‌تر به بررسی دستی می‌رود و refId و اعلان مدیر ثبت می‌شود',
  async (t) => {
    if (!dbAvailable) return unavailable(t, 'Postgres در دسترس نیست');  
    const suffix = crypto.randomUUID();
    const instructor = await prisma.user.create({
      data: {
        email: `stale-checkout-${suffix}@example.test`,
        role: 'Instructor',
      },
    });
    const currentSubscription = await prisma.subscription.create({
      data: {
        instructorId: instructor.id,
        planId: 'vip',
        startDate: new Date(Date.now() - DAY_MS),
        endDate: new Date(Date.now() + DAY_MS),
      },
    });
    const authority = `STALE-GOLD-${suffix}`;
    const payment = await prisma.payment.create({
      data: {
        instructorId: instructor.id,
        planId: 'gold',
        amount: 99000,
        authority,
        status: 'Pending',
      },
    });
  
    try {
      assert.equal(
        await handlePaymentCallback({ authority, status: 'OK' }),
        'manual_review',
      );
      const reviewRequired = await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
      });
      assert.equal(reviewRequired.status, 'ReviewRequired');
      assert.equal(reviewRequired.refId, 12345);
      assert.equal(reviewRequired.subscriptionId, null);
      assert.equal(
        await prisma.subscription.count({
          where: { instructorId: instructor.id },
        }),
        1,
      );
  
      const alerts = await prisma.notification.findMany({
        where: {
          targetRoles: { has: 'SuperAdmin' },
          title: { contains: authority },
        },
      });
      assert.equal(alerts.length, 1);
      assert.match(alerts[0].title, /کد پیگیری زرین‌پال: 12345/);
  
      // Repeated callbacks do not create a second alert or activate the lower plan.
      assert.equal(
        await handlePaymentCallback({ authority, status: 'OK' }),
        'manual_review',
      );
      assert.equal(
        await prisma.notification.count({
          where: {
            targetRoles: { has: 'SuperAdmin' },
            title: { contains: authority },
          },
        }),
        1,
      );
  
      await prisma.subscription.update({
        where: { id: currentSubscription.id },
        data: { endDate: new Date(Date.now() - 1000) },
      });
      assert.equal(
        await handlePaymentCallback({ authority, status: 'OK' }),
        'manual_review',
      );
      assert.equal(
        await prisma.subscription.count({
          where: { instructorId: instructor.id },
        }),
        1,
        'a payment moved to manual review is never silently activated later',
      );
    } finally {
      await cleanup(instructor.id, authority);
    }
  },
);

test('callback تکراریِ یه authority فقط یک اشتراک می‌سازه', async (t) => {
  if (!dbAvailable) return unavailable(t, 'Postgres در دسترس نیست');
  const { instructor, authorities } = await createInstructorWithPendingGold(1);
  try {
    const [authority] = authorities;
    const results = await Promise.all([
      handlePaymentCallback({ authority, status: 'OK' }),
      handlePaymentCallback({ authority, status: 'OK' }),
      handlePaymentCallback({ authority, status: 'OK' }),
    ]);
    assert.ok(results.every((r) => r === 'success'));
    const subs = await prisma.subscription.count({
      where: { instructorId: instructor.id },
    });
    assert.equal(subs, 1);
  } finally {
    await cleanup(instructor.id);
  }
});

test('استرداد هم‌زمان با تسویه‌ی پرداخت بعدی deadlock نمی‌کنه', async (t) => {
  if (!dbAvailable) return unavailable(t, 'Postgres در دسترس نیست');
  const { instructor, authorities } = await createInstructorWithPendingGold(2);
  try {
    assert.equal(
      await handlePaymentCallback({ authority: authorities[0], status: 'OK' }),
      'success',
    );
    const first = await prisma.payment.findUniqueOrThrow({
      where: { authority: authorities[0] },
    });

    const [refunded, settled] = await Promise.all([
      refundPayment(first.id),
      handlePaymentCallback({ authority: authorities[1], status: 'OK' }),
    ]);
    assert.equal(refunded.status, 'Refunded');
    assert.equal(settled, 'success');
  } finally {
    await cleanup(instructor.id);
  }
});

test('manual subscription assignment and its audit record commit together', async (t) => {
  if (!dbAvailable) return unavailable(t, 'Postgres unavailable');
  const suffix = crypto.randomUUID();
  const admin = await prisma.user.create({
    data: { email: `audit-admin-${suffix}@example.test`, role: 'SuperAdmin' },
  });
  const owner = await prisma.user.create({
    data: { email: `audit-owner-${suffix}@example.test`, role: 'Instructor' },
  });
  try {
    const assigned = await selectPlan(owner.id, 'gold', admin.id);
    const events = await prisma.adminAuditLog.findMany({
      where: { adminId: admin.id, targetId: owner.id },
    });
    assert.equal(events.length, 1);
    assert.equal(events[0].action, 'instructor.plan_change');
    assert.equal(
      (events[0].after as { subscriptionId: string }).subscriptionId,
      assigned.id,
    );
    await assert.rejects(selectPlan(owner.id, 'vip', `missing-${suffix}`));
    assert.equal(
      await prisma.subscription.count({ where: { instructorId: owner.id } }),
      1,
      'failed audit rolls back assignment',
    );
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { adminId: admin.id } });
    await cleanup(owner.id);
    await prisma.user.delete({ where: { id: admin.id } });
  }
});
