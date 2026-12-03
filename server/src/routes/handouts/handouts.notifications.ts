export type HandoutNotificationGroup = {
  approvalStatus: 'Pending' | 'Approved' | 'Rejected';
  students: { id: string }[];
};

// Keep recipient selection pure and deduplicate students across approved groups.
export function collectApprovedHandoutRecipients(
  groups: HandoutNotificationGroup[],
): string[] {
  const studentIds = new Set<string>();
  for (const group of groups) {
    if (group.approvalStatus !== 'Approved') continue;
    for (const student of group.students) {
      studentIds.add(student.id);
    }
  }
  return [...studentIds];
}
