// Pure authorization helpers: keep these independent from Prisma, Redis, and Socket.IO.
export type StudentGroupMembership = {
  id: string;
  category: string;
  instructorId: string;
  approvalStatus: 'Pending' | 'Approved' | 'Rejected';
};

export type StudentGroupAccess = Pick<
  StudentGroupMembership,
  'id' | 'category' | 'instructorId'
>;

// Fail closed: only approved memberships may grant access to private learning content.
export function filterApprovedStudentGroups(
  groups: StudentGroupMembership[],
): StudentGroupAccess[] {
  return groups
    .filter((group) => group.approvalStatus === 'Approved')
    .map(({ id, category, instructorId }) => ({ id, category, instructorId }));
}

export function studentVisibilityWhere(groups: StudentGroupAccess[]) {
  if (groups.length === 0) {
    return { id: 'never-matches' };
  }

  const groupIds = groups.map((group) => group.id);
  return {
    OR: [
      { groupId: { in: groupIds } },
      {
        groupId: null,
        OR: groups.map((group) => ({
          category: group.category,
          instructorId: group.instructorId,
        })),
      },
    ],
  };
}

export function studentCanSeeHandout(
  handout: {
    category: string;
    groupId: string | null;
    instructorId: string;
  },
  groups: StudentGroupAccess[],
): boolean {
  if (handout.groupId) {
    return groups.some((group) => group.id === handout.groupId);
  }

  return groups.some(
    (group) =>
      group.category === handout.category &&
      group.instructorId === handout.instructorId,
  );
}
