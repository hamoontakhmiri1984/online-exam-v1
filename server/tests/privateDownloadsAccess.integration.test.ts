import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import express from 'express';

import { prisma } from '../src/lib/prisma';
import { redis } from '../src/lib/redis';
import { rateLimitRedis } from '../src/lib/rateLimitRedis';
import { waitForRedis } from '../src/lib/redisConnection';
import { issueTokenPair } from '../src/lib/authTokens';
import { revokeSession } from '../src/lib/session';
import type { Role } from '../src/lib/jwt';
import handouts from '../src/routes/handouts/handouts.routes';
import lessonSessions from '../src/routes/lessonSessions/lessonSessions.routes';
import { errorHandler } from '../src/middleware/errorHandler';
import { unavailable } from './helpers/serviceGuard';

type Actor = { id: string; role: Role; accessToken: string };

let ready = false;
let server: Server | undefined;
let base = '';
const userIds: string[] = [];
const groupIds: string[] = [];
const handoutIds: string[] = [];
const lessonSessionIds: string[] = [];

before(async () => {
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    await Promise.all([waitForRedis(redis), waitForRedis(rateLimitRedis)]);
    ready = true;
  } catch {
    return;
  }

  const app = express();
  app.use(express.json());
  app.use('/handouts', handouts);
  app.use('/lesson-sessions', lessonSessions);
  app.use(errorHandler);

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', resolve));
  base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => {
      server!.close(() => resolve());
      server!.closeAllConnections();
    });
  }

  if (ready) {
    await prisma.handout.deleteMany({ where: { id: { in: handoutIds } } });
    await prisma.lessonSession.deleteMany({
      where: { id: { in: lessonSessionIds } },
    });
    await prisma.group.deleteMany({ where: { id: { in: groupIds } } });

    for (const id of userIds) {
      await revokeSession(id).catch(() => undefined);
    }
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  await prisma.$disconnect();
  if (redis.isOpen) redis.destroy();
  if (rateLimitRedis.isOpen) rateLimitRedis.destroy();
});

async function actor(role: Role): Promise<Actor> {
  const user = await prisma.user.create({
    data: {
      email: 'private-download-' + randomUUID() + '@example.test',
      role,
      emailVerifiedAt: new Date(),
    },
  });
  userIds.push(user.id);
  const tokens = await issueTokenPair(user.id, role);
  return { id: user.id, role, accessToken: tokens.accessToken };
}

async function group(
  instructorId: string,
  name: string,
  approvalStatus: 'Approved' | 'Pending',
  studentId?: string,
) {
  const value = await prisma.group.create({
    data: {
      name,
      category: 'private-download-test',
      joinCode: randomUUID(),
      instructorId,
      approvalStatus,
      ...(studentId ? { students: { connect: { id: studentId } } } : {}),
    },
  });
  groupIds.push(value.id);
  return value;
}

async function request(path: string, token?: string) {
  const response = await fetch(base + path, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

test(
  'private handout, lesson video, and attachment signed URLs enforce the role and approved-membership matrix',
  async (t) => {
    if (!ready) return unavailable(t, 'PostgreSQL/Redis unavailable');

    const [owner, otherInstructor, student, pendingStudent, outsider, admin] =
      await Promise.all([
        actor('Instructor'),
        actor('Instructor'),
        actor('Student'),
        actor('Student'),
        actor('Student'),
        actor('SuperAdmin'),
      ]);

    const approvedGroup = await group(
      owner.id,
      'approved-content-group',
      'Approved',
      student.id,
    );
    const pendingGroup = await group(
      owner.id,
      'pending-content-group',
      'Pending',
      pendingStudent.id,
    );

    const approvedHandout = await prisma.handout.create({
      data: {
        title: 'Private approved handout',
        category: approvedGroup.category,
        groupId: approvedGroup.id,
        instructorId: owner.id,
        fileName: 'approved.pdf',
        fileUrl: 'lesson-attachments/' + owner.id + '/approved.pdf',
        fileSize: 128,
      },
    });
    handoutIds.push(approvedHandout.id);

    const pendingHandout = await prisma.handout.create({
      data: {
        title: 'Private pending handout',
        category: pendingGroup.category,
        groupId: pendingGroup.id,
        instructorId: owner.id,
        fileName: 'pending.pdf',
        fileUrl: 'lesson-attachments/' + owner.id + '/pending.pdf',
        fileSize: 128,
      },
    });
    handoutIds.push(pendingHandout.id);

    const approvedSession = await prisma.lessonSession.create({
      data: {
        category: approvedGroup.category,
        title: 'Private approved lesson',
        description: 'Access-control fixture',
        videoType: 'UPLOAD',
        videoFileName: 'lesson.mp4',
        videoObjectUrl: 'lesson-videos/' + owner.id + '/lesson.mp4',
        groups: { connect: { id: approvedGroup.id } },
        attachments: {
          create: {
            fileName: 'slides.pdf',
            fileUrl: 'lesson-attachments/' + owner.id + '/slides.pdf',
            fileSize: 256,
          },
        },
      },
      include: { attachments: true },
    });
    lessonSessionIds.push(approvedSession.id);
    const attachmentId = approvedSession.attachments[0].id;

    const pendingSession = await prisma.lessonSession.create({
      data: {
        category: pendingGroup.category,
        title: 'Private pending lesson',
        description: 'Pending membership must not grant access',
        videoType: 'UPLOAD',
        videoFileName: 'pending.mp4',
        videoObjectUrl: 'lesson-videos/' + owner.id + '/pending.mp4',
        groups: { connect: { id: pendingGroup.id } },
      },
    });
    lessonSessionIds.push(pendingSession.id);

    const handoutUrl = (id: string) => '/handouts/' + id + '/signed-url';
    const videoUrl = (id: string) =>
      '/lesson-sessions/' + id + '/video/signed-url';
    const attachmentUrl = (id: string) =>
      '/lesson-sessions/attachments/' + id + '/signed-url';

    // These SDK-generated URLs are signed locally; no S3 request is sent.
    for (const path of [
      handoutUrl(approvedHandout.id),
      videoUrl(approvedSession.id),
      attachmentUrl(attachmentId),
    ]) {
      for (const permitted of [student, owner, admin]) {
        const result = await request(path, permitted.accessToken);
        assert.equal(
          result.status,
          200,
          permitted.role + ' should access ' + path,
        );
        assert.equal(typeof result.body?.url, 'string');
        assert.match(result.body.url, /^https?:\/\//);
      }
    }

    // Pending membership is never sufficient, even when the object exists.
    for (const path of [
      handoutUrl(pendingHandout.id),
      videoUrl(pendingSession.id),
    ]) {
      const result = await request(path, pendingStudent.accessToken);
      assert.equal(result.status, 403, 'pending member must be denied ' + path);
    }

    // No membership and unrelated instructors cannot retrieve any private URL.
    for (const path of [
      handoutUrl(approvedHandout.id),
      videoUrl(approvedSession.id),
      attachmentUrl(attachmentId),
    ]) {
      for (const denied of [outsider, pendingStudent, otherInstructor]) {
        const result = await request(path, denied.accessToken);
        assert.equal(
          result.status,
          403,
          denied.role + ' must be denied ' + path,
        );
        assert.equal(result.body?.url, undefined);
      }
    }

    // Anonymous requests must not reach private-download handlers.
    for (const path of [
      handoutUrl(approvedHandout.id),
      videoUrl(approvedSession.id),
      attachmentUrl(attachmentId),
    ]) {
      assert.equal((await request(path)).status, 401);
    }
  },
);
