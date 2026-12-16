import test from 'node:test';
import assert from 'node:assert/strict';

import { createExamSchema } from '../src/validation/examSchemas';
import {
  createHandoutSchema,
  updateHandoutSchema,
} from '../src/validation/handoutSchemas';
import {
  createSessionSchema,
  lessonSessionGroupQuerySchema,
} from '../src/validation/lessonSchemas';
import { MAX_ATTACHMENT_SIZE_BYTES } from '../src/validation/uploadSchemas';

const video = {
  type: 'upload' as const,
  fileName: 'lesson.mp4',
  objectKey: 'lesson-videos/teacher-1/video.mp4',
};

const lessonInput = {
  category: 'ریاضی',
  groupIds: ['group-1'],
  title: 'جلسه اول',
  video,
  attachments: [
    {
      fileName: 'notes.pdf',
      objectKey: 'lesson-attachments/teacher-1/notes.pdf',
      fileSize: MAX_ATTACHMENT_SIZE_BYTES,
    },
  ],
};

const handoutInput = {
  title: 'جزوه ریاضی',
  category: 'ریاضی',
  fileName: 'notes.pdf',
  objectKey: 'lesson-attachments/teacher-1/notes.pdf',
  fileSize: MAX_ATTACHMENT_SIZE_BYTES,
};

test('lesson and handout schemas enforce the 20 MiB upload limit', () => {
  assert.equal(createSessionSchema.safeParse(lessonInput).success, true);
  assert.equal(createHandoutSchema.safeParse(handoutInput).success, true);
  assert.equal(updateHandoutSchema.safeParse(handoutInput).success, true);

  const oversizedLesson = {
    ...lessonInput,
    attachments: [
      {
        ...lessonInput.attachments[0],
        fileSize: MAX_ATTACHMENT_SIZE_BYTES + 1,
      },
    ],
  };
  const oversizedHandout = {
    ...handoutInput,
    fileSize: MAX_ATTACHMENT_SIZE_BYTES + 1,
  };

  assert.equal(createSessionSchema.safeParse(oversizedLesson).success, false);
  assert.equal(createHandoutSchema.safeParse(oversizedHandout).success, false);
  assert.equal(updateHandoutSchema.safeParse(oversizedHandout).success, false);
});

test('lesson schema validates group IDs without extra collection caps', () => {
  const manyGroups = {
    ...lessonInput,
    groupIds: Array.from({ length: 501 }, (_, index) => `group-${index}`),
  };
  const manyAttachments = {
    ...lessonInput,
    attachments: Array.from({ length: 101 }, (_, index) => ({
      fileName: `file-${index}.pdf`,
      objectKey: `lesson-attachments/teacher-1/file-${index}.pdf`,
      fileSize: 1024,
    })),
  };

  assert.equal(createSessionSchema.safeParse(manyGroups).success, true);
  assert.equal(createSessionSchema.safeParse(manyAttachments).success, true);

  for (const groupIds of [
    ['   '],
    ['x'.repeat(129)],
    ['group-1', ' group-1 '],
  ]) {
    assert.equal(
      createSessionSchema.safeParse({ ...lessonInput, groupIds }).success,
      false,
    );
  }
});

test('exam group IDs are bounded, valid and unique', () => {
  const examInput = {
    title: 'آزمون ریاضی',
    category: 'ریاضی',
    groupIds: ['group-1'],
    scheduledAt: '2026-12-20T10:00:00.000Z',
    durationMinutes: 30,
  };

  assert.equal(createExamSchema.safeParse(examInput).success, true);
  assert.equal(
    createExamSchema.safeParse({
      ...examInput,
      durationMinutes: 2_147_483_647,
    }).success,
    true,
  );
  assert.equal(
    createExamSchema.safeParse({
      ...examInput,
      durationMinutes: 2_147_483_648,
    }).success,
    false,
  );
  assert.equal(
    createExamSchema.safeParse({
      ...examInput,
      groupIds: Array.from({ length: 501 }, (_, index) => `group-${index}`),
    }).success,
    true,
  );
  assert.equal(
    createExamSchema.safeParse({
      ...examInput,
      groupIds: ['group-1', 'group-1'],
    }).success,
    false,
  );
  assert.equal(
    createExamSchema.safeParse({
      ...examInput,
      groupIds: ['x'.repeat(129)],
    }).success,
    false,
  );
});

test('lesson group query validates bounded identifiers', () => {
  assert.equal(lessonSessionGroupQuerySchema.parse({}).groupId, undefined);
  assert.equal(
    lessonSessionGroupQuerySchema.parse({ groupId: '' }).groupId,
    undefined,
  );
  assert.equal(
    lessonSessionGroupQuerySchema.parse({ groupId: ' group-1 ' }).groupId,
    'group-1',
  );

  for (const groupId of [
    '   ',
    'x'.repeat(129),
    ['group-1'],
    { id: 'group-1' },
  ]) {
    assert.equal(
      lessonSessionGroupQuerySchema.safeParse({ groupId }).success,
      false,
    );
  }
});
