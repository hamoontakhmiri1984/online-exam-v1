import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { prisma } from '../src/lib/prisma';
import {
  loadStudentGroupContext,
  studentCanSeeHandout,
  studentVisibilityWhere,
} from '../src/routes/handouts/handouts.service';
import { unavailable } from './helpers/serviceGuard';

let dbAvailable = false;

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
});

after(async () => {
  await prisma.$disconnect().catch(() => undefined);
});

test('جزوه‌ها فقط از گروه‌های تأییدشده‌ی دانشجو قابل مشاهده و دانلود هستند', async (t) => {
  if (!dbAvailable) return unavailable(t, 'Postgres در دسترس نیست');

  const suffix = crypto.randomUUID();
  const instructor = await prisma.user.create({
    data: {
      email: `handout-owner-${suffix}@example.test`,
      role: 'Instructor',
    },
  });
  const otherInstructor = await prisma.user.create({
    data: {
      email: `handout-other-${suffix}@example.test`,
      role: 'Instructor',
    },
  });
  const student = await prisma.user.create({
    data: {
      email: `handout-student-${suffix}@example.test`,
      role: 'Student',
    },
  });

  const approvedCategory = `approved-${suffix}`;
  const pendingCategory = `pending-${suffix}`;
  const approvedGroup = await prisma.group.create({
    data: {
      name: 'Approved group',
      category: approvedCategory,
      joinCode: `HA-${suffix}`,
      instructorId: instructor.id,
      approvalStatus: 'Approved',
      students: { connect: { id: student.id } },
    },
  });
  const pendingGroup = await prisma.group.create({
    data: {
      name: 'Pending group',
      category: pendingCategory,
      joinCode: `HP-${suffix}`,
      instructorId: instructor.id,
      approvalStatus: 'Pending',
      students: { connect: { id: student.id } },
    },
  });

  const handoutData = {
    title: 'Private handout',
    description: null,
    fileName: 'lesson.pdf',
    fileSize: 1024,
    fileUrl: `lesson-attachments/${suffix}/lesson.pdf`,
  };
  const handouts = await Promise.all([
    prisma.handout.create({
      data: {
        ...handoutData,
        title: 'Approved group handout',
        fileUrl: `lesson-attachments/${suffix}/approved.pdf`,
        category: approvedCategory,
        groupId: approvedGroup.id,
        instructorId: instructor.id,
      },
    }),
    prisma.handout.create({
      data: {
        ...handoutData,
        title: 'Pending group handout',
        fileUrl: `lesson-attachments/${suffix}/pending.pdf`,
        category: pendingCategory,
        groupId: pendingGroup.id,
        instructorId: instructor.id,
      },
    }),
    prisma.handout.create({
      data: {
        ...handoutData,
        title: 'Approved category handout',
        fileUrl: `lesson-attachments/${suffix}/approved-category.pdf`,
        category: approvedCategory,
        instructorId: instructor.id,
      },
    }),
    prisma.handout.create({
      data: {
        ...handoutData,
        title: 'Pending category handout',
        fileUrl: `lesson-attachments/${suffix}/pending-category.pdf`,
        category: pendingCategory,
        instructorId: instructor.id,
      },
    }),
    prisma.handout.create({
      data: {
        ...handoutData,
        title: 'Other instructor handout',
        fileUrl: `lesson-attachments/${suffix}/other-instructor.pdf`,
        category: approvedCategory,
        instructorId: otherInstructor.id,
      },
    }),
  ]);

  try {
    const groups = await loadStudentGroupContext(student.id);
    assert.deepEqual(
      groups.map((group) => group.id),
      [approvedGroup.id],
      'گروه Pending نباید وارد context مجوز شود',
    );

    const visible = await prisma.handout.findMany({
      where: studentVisibilityWhere(groups),
    });
    assert.deepEqual(
      visible.map((handout) => handout.id).sort(),
      [handouts[0].id, handouts[2].id].sort(),
      'لیست فقط جزوه گروه و دسته‌بندی تأییدشده از همان مدرس را برمی‌گرداند',
    );

    assert.equal(studentCanSeeHandout(handouts[0], groups), true);
    assert.equal(studentCanSeeHandout(handouts[1], groups), false);
    assert.equal(studentCanSeeHandout(handouts[2], groups), true);
    assert.equal(studentCanSeeHandout(handouts[3], groups), false);
    assert.equal(studentCanSeeHandout(handouts[4], groups), false);
  } finally {
    await prisma.handout.deleteMany({
      where: { id: { in: handouts.map((handout) => handout.id) } },
    });
    await prisma.group.deleteMany({
      where: { id: { in: [approvedGroup.id, pendingGroup.id] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [student.id, instructor.id, otherInstructor.id] } },
    });
  }
});
