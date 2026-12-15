export const queryKeys = {
  groups: {
    all: ['groups'] as const,
    approvedInstructors: ['groups', 'approved-instructors'] as const,
    students: (userId: string) => ['groups', 'students', userId] as const,
  },
} as const;
