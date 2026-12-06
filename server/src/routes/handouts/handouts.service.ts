import { prisma } from '../../lib/prisma';
import {
  filterApprovedStudentGroups,
  type StudentGroupAccess,
} from './handouts.access';
import { notifyUser } from '../../lib/notifications';
import type { Role } from '../../lib/jwt';
import { collectApprovedHandoutRecipients } from './handouts.notifications';

export {
  filterApprovedStudentGroups,
  studentCanSeeHandout,
  studentVisibilityWhere,
} from './handouts.access';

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

// Expose stored fileUrl as objectKey; private downloads require an authorized signed URL.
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

  // Keep the explicit filter as defense in depth if the query is later reused or changed.
  return filterApprovedStudentGroups(user?.groupsMember ?? []);
}

export async function loadOwnedHandout(id: string, userId: string, role: Role) {
  const handout = await prisma.handout.findUnique({ where: { id } });
  if (!handout) return { handout: null, allowed: false };
  if (role === 'SuperAdmin') return { handout, allowed: true };
  return { handout, allowed: handout.instructorId === userId };
}

// Notify only students who can actually access the newly created handout.
export async function notifyAudienceAboutHandout(handout: DbHandout) {
  if (handout.groupId) {
    const group = await prisma.group.findUnique({
      where: { id: handout.groupId },
      select: {
        approvalStatus: true,
        students: { select: { id: true } },
      },
    });
    if (!group || group.approvalStatus !== 'Approved') return;

    const studentIds = collectApprovedHandoutRecipients([group]);
    await Promise.all(
      studentIds.map((id) =>
        notifyUser(id, `جزوه‌ی جدید «${handout.title}» اضافه شد`, 'info'),
      ),
    );
    return;
  }

  const groups = await prisma.group.findMany({
    where: {
      instructorId: handout.instructorId,
      category: handout.category,
      approvalStatus: 'Approved',
    },
    select: {
      approvalStatus: true,
      students: { select: { id: true } },
    },
  });
  const studentIds = collectApprovedHandoutRecipients(groups);
  await Promise.all(
    studentIds.map((id) =>
      notifyUser(id, `جزوه‌ی جدید «${handout.title}» اضافه شد`, 'info'),
    ),
  );
}
