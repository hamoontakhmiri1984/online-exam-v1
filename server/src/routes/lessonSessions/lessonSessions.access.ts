// Pure ownership checks: keep authorization rules independently testable.
export function instructorOwnsAllSessionGroups(
  sessionGroupIds: string[],
  ownedGroupIds: Set<string>,
): boolean {
  return (
    sessionGroupIds.length > 0 &&
    sessionGroupIds.every((groupId) => ownedGroupIds.has(groupId))
  );
}
