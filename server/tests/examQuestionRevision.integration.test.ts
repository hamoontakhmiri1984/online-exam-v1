import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { prisma } from '../src/lib/prisma';
import { redis } from '../src/lib/redis';
import {
  createExamQuestion,
  createExamQuestionsBulk,
  deleteExamQuestion,
  updateExamQuestion,
} from '../src/routes/questions/examQuestions.service';
import { importBankQuestionsToExam } from '../src/routes/questions/questionBankImport.service';
import { unavailable } from './helpers/serviceGuard';

let dbAvailable = false;
const createdUserIds: string[] = [];
const createdExamIds: string[] = [];

before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

after(async () => {
  if (createdExamIds.length) {
    await prisma.examAttempt.deleteMany({
      where: { examId: { in: createdExamIds } },
    });
    await prisma.exam.deleteMany({
      where: { id: { in: createdExamIds } },
    });
  }
  if (createdUserIds.length) {
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
  }
  await prisma.$disconnect().catch(() => undefined);
  if (redis.isOpen) redis.destroy();
});

async function fixture() {
  const suffix = randomUUID();
  const instructor = await prisma.user.create({
    data: {
      email: `question-revision-i-${suffix}@example.test`,
      role: 'Instructor',
    },
  });
  const student = await prisma.user.create({
    data: {
      email: `question-revision-s-${suffix}@example.test`,
      role: 'Student',
    },
  });
  createdUserIds.push(instructor.id, student.id);

  const exam = await prisma.exam.create({
    data: {
      title: 'question-revision-test',
      category: 'test',
      scheduledAt: new Date(Date.now() - 60_000),
      durationMinutes: 30,
      instructorId: instructor.id,
    },
  });
  createdExamIds.push(exam.id);
  return { instructor, student, exam };
}

const input = (text: string) => ({
  text,
  options: ['A', 'B'],
  correctOptionIndex: 1,
});

async function revision(examId: string): Promise<number> {
  const exam = await prisma.exam.findUniqueOrThrow({
    where: { id: examId },
    select: { questionsRevision: true },
  });
  return exam.questionsRevision;
}

test('every successful question write increments revision atomically', async (t) => {
  if (!dbAvailable) return unavailable(t, 'PostgreSQL در دسترس نیست');
  const ctx = await fixture();

  assert.equal(await revision(ctx.exam.id), 0);
  const originalUpdatedAt = ctx.exam.updatedAt;

  const first = await createExamQuestion(ctx.exam.id, {
    ...input('first'),
    type: 'MULTI',
    correctOptionIndexes: [0, 1],
  });
  assert.equal(first.typeSnapshot, 'MULTI');
  assert.deepEqual(first.correctOptionIndexesSnapshot, [0, 1]);
  assert.equal(await revision(ctx.exam.id), 1);
  const afterQuestionWrite = await prisma.exam.findUniqueOrThrow({
    where: { id: ctx.exam.id },
    select: { updatedAt: true },
  });
  assert.equal(
    afterQuestionWrite.updatedAt.getTime(),
    originalUpdatedAt.getTime(),
  );

  const bulk = await createExamQuestionsBulk(ctx.exam.id, [
    input('second'),
    input('third'),
  ]);
  assert.equal(bulk.length, 2);
  assert.equal(bulk[0].typeSnapshot, 'SINGLE');
  assert.deepEqual(bulk[0].correctOptionIndexesSnapshot, [1]);
  assert.equal(await revision(ctx.exam.id), 2);

  const updated = await updateExamQuestion(ctx.exam.id, first.id, {
    ...input('updated'),
    type: 'TRUE_FALSE',
    correctOptionIndexes: [1],
  });
  assert.equal(updated.typeSnapshot, 'TRUE_FALSE');
  assert.deepEqual(updated.correctOptionIndexesSnapshot, [1]);
  assert.equal(await revision(ctx.exam.id), 3);

  await deleteExamQuestion(ctx.exam.id, bulk[0].id);
  assert.equal(await revision(ctx.exam.id), 4);
});

test('bank import copies source question type and all correct option indexes into exam snapshots', async (t) => {
  if (!dbAvailable) return unavailable(t, 'PostgreSQL در دسترس نیست');
  const ctx = await fixture();
  const bank = await prisma.questionBank.create({
    data: {
      name: 'typed-question-bank',
      category: 'test',
      instructorId: ctx.instructor.id,
    },
  });
  const sourceQuestion = await prisma.question.create({
    data: {
      bankId: bank.id,
      text: 'choose all correct answers',
      options: ['A', 'B', 'C'],
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 2],
      type: 'MULTI',
    },
  });

  const [snapshot] = await importBankQuestionsToExam(
    ctx.exam.id,
    [sourceQuestion.id],
    ctx.instructor.id,
  );

  assert.equal(snapshot.typeSnapshot, 'MULTI');
  assert.equal(snapshot.correctIndexSnapshot, 0);
  assert.deepEqual(snapshot.correctOptionIndexesSnapshot, [0, 2]);
  assert.deepEqual(snapshot.optionsSnapshot, ['A', 'B', 'C']);
});

test('question edits remain blocked after the first attempt and do not advance revision', async (t) => {
  if (!dbAvailable) return unavailable(t, 'PostgreSQL در دسترس نیست');
  const ctx = await fixture();
  const first = await createExamQuestion(ctx.exam.id, input('locked question'));
  const currentRevision = await revision(ctx.exam.id);
  const startedAt = new Date();

  await prisma.examAttempt.create({
    data: {
      examId: ctx.exam.id,
      studentId: ctx.student.id,
      answers: {},
      correctCount: 0,
      totalQuestions: 0,
      startedAt,
      expiresAt: new Date(startedAt.getTime() + 30 * 60_000),
    },
  });

  await assert.rejects(
    updateExamQuestion(ctx.exam.id, first.id, input('must not change')),
    (error: unknown) =>
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      error.statusCode === 409,
  );
  assert.equal(await revision(ctx.exam.id), currentRevision);
});
