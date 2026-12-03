import { prisma } from '../../lib/prisma';
import {
  filterApprovedStudentGroups,
  type StudentGroupAccess,
} from './handouts.access';

export {
  filterApprovedStudentGroups,
  studentCanSeeHandout,
  studentVisibilityWhere,
} from './handouts.access';

import { notifyUser } from '../../lib/notifications';
import type { Role } from '../../lib/jwt';

export type DbHandout = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  groupId: string | null;
  instructorId: string;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  createdAt: Date;
};

// Expose stored fileUrl as objectKey; private downloads require an
// authorized signed URL.
export function serializeHandout(h: DbHandout) {
  return {
    id: h.id,
    title: h.title,
    description: h.description ?? undefined,
    category: h.category,
    groupId: h.groupId,
    instructorId: h.instructorId,
    fileName: h.fileName,
    objectKey: h.fileUrl,
    fileSize: h.fileSize,
    createdAt: h.createdAt.toISOString(),
  };
}

export type { StudentGroupAccess } from './handouts.access';

export async function loadStudentGroupContext(
  studentId: string,
): Promise<StudentGroupAccess[]> {
  const user = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      groupsMember: {
        where: { approvalStatus: 'Approved' },
        select: {
          id: true,
          category: true,
          instructorId: true,
          approvalStatus: true,
        },
      },
    },
  });

  // Keep the explicit filter as defense in depth if the query is later reused
  // or changed.
  return filterApprovedStudentGroups(user?.groupsMember ?? []);
}

export async function loadOwnedHandout(
  id: string,
  userId: string,
  role: Role,
) {
  const handout = await prisma.handout.findUnique({ where: { id } });
  if (!handout) return { handout: null, allowed: false };
  if (role === 'SuperAdmin') return { handout, allowed: true };
  return { handout, allowed: handout.instructorId === userId };
}

// Notification delivery must not fail a successful handout creation.
export async function notifyAudienceAboutHandout(handout: DbHandout) {
  if (handout.groupId) {
    const group = await prisma.group.findUnique({
      where: { id: handout.groupId },
      include: { students: { select: { id: true } } },
    });
    if (!group) return;
    await Promise.all(
      group.students.map((s) =>
        notifyUser(s.id, `جزوه‌ی جدید «${handout.title}» اضافه شد`, 'info'),
      ),
    );
    return;
  }

  const groups = await prisma.group.findMany({
    where: { instructorId: handout.instructorId, category: handout.category },
    include: { students: { select: { id: true } } },
  });
  const studentIds = new Set<string>();
  for (const g of groups) {
    for (const s of g.students) studentIds.add(s.id);
  }
  await Promise.all(
    [...studentIds].map((id) =>
      notifyUser(id, `جزوه‌ی جدید «${handout.title}» اضافه شد`, 'info'),
    ),
  );
}
