import { Router } from 'express';
import type { Prisma } from '@prisma/client';

import { prisma } from '../../lib/prisma';
import { asyncHandler } from '../../lib/asyncHandler';
import { badRequest, notFound } from '../../lib/errors';
import {
  optionalString,
  pagedResult,
  parsePaging,
  userSearchWhere,
} from '../../lib/adminPaging';
import { loadCurrentPlans, loadInstructorStats } from '../../lib/adminStats';
import { routeIdSchema } from '../../validation/routeParamsSchema';
import instructorDetailRoutes from './instructorDetail.routes';

const router = Router();

function userOrder(value: unknown): Prisma.UserOrderByWithRelationInput[] {
  const order = value === undefined ? 'newest' : optionalString(value);
  if (order === 'name')
    return [
      { name: { sort: 'asc', nulls: 'last' } },
      { username: 'asc' },
      { id: 'asc' },
    ];
  if (order !== 'newest' && order !== 'oldest')
    throw badRequest('ترتیب نامعتبر است');
  return [{ createdAt: order === 'newest' ? 'desc' : 'asc' }, { id: 'desc' }];
}

const APPROVAL_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;
type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

const instructorSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  username: true,
  approvalStatus: true,
  organizationName: true,
  createdAt: true,
} as const;

router.get(
  '/instructors',
  asyncHandler(async (req, res) => {
    const paging = parsePaging(req.query);
    const orderBy = userOrder(req.query.order);
    const status = optionalString(req.query.status);
    if (status && !APPROVAL_STATUSES.includes(status as ApprovalStatus)) {
      throw badRequest('status نامعتبره');
    }

    const where: Prisma.UserWhereInput = {
      role: 'Instructor',
      ...(status ? { approvalStatus: status as ApprovalStatus } : {}),
      ...userSearchWhere(paging.q),
    };

    const [rows, total, statusGroups] = await Promise.all([
      prisma.user.findMany({
        where,
        select: instructorSelect,
        orderBy,
        skip: paging.skip,
        take: paging.take,
      }),
      prisma.user.count({ where }),
      prisma.user.groupBy({
        by: ['approvalStatus'],
        where: { role: 'Instructor' },
        _count: { _all: true },
      }),
    ]);

    const ids = rows.map((r) => r.id);
    const [stats, plans] = await Promise.all([
      loadInstructorStats(ids),
      loadCurrentPlans(ids),
    ]);

    const statusCounts = { Pending: 0, Approved: 0, Rejected: 0 };
    for (const g of statusGroups) {
      statusCounts[g.approvalStatus] = g._count._all;
    }

    res.json({
      ...pagedResult(
        rows.map((r) => ({
          ...r,
          plan: plans.get(r.id),
          stats: stats.get(r.id),
        })),
        total,
        paging,
      ),
      statusCounts,
    });
  }),
);

router.use('/instructors/:instructorId', instructorDetailRoutes);

const studentGroupsSelect = {
  groupsMember: {
    select: {
      id: true,
      name: true,
      category: true,
      instructor: { select: { id: true, name: true } },
    },
    orderBy: { name: 'asc' },
  },
} as const satisfies Prisma.UserSelect;

type StudentWithGroups = {
  groupsMember: {
    id: string;
    name: string;
    category: string;
    instructor: { id: string; name: string | null };
  }[];
};

// Students can belong to multiple instructors through group membership.
function groupByInstructor(student: StudentWithGroups) {
  const map = new Map<
    string,
    {
      id: string;
      name: string;
      groups: { id: string; name: string; category: string }[];
    }
  >();
  for (const g of student.groupsMember) {
    const entry = map.get(g.instructor.id) ?? {
      id: g.instructor.id,
      name: g.instructor.name ?? '',
      groups: [],
    };
    entry.groups.push({ id: g.id, name: g.name, category: g.category });
    map.set(g.instructor.id, entry);
  }
  return [...map.values()];
}

const studentBaseSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  username: true,
  createdAt: true,
} as const;

router.get(
  '/students',
  asyncHandler(async (req, res) => {
    const paging = parsePaging(req.query);
    const orderBy = userOrder(req.query.order);
    const rawInstructorId = optionalString(req.query.instructorId);
    const parsedInstructorId =
      rawInstructorId === undefined
        ? undefined
        : routeIdSchema.safeParse(rawInstructorId);
    if (parsedInstructorId && !parsedInstructorId.success) {
      throw badRequest('شناسه مدرس نامعتبر است');
    }
    const instructorId = parsedInstructorId?.data;
    const ungrouped = req.query.ungrouped === 'true';
    if (instructorId && ungrouped) {
      throw badRequest('instructorId و ungrouped با هم قابل استفاده نیستند');
    }

    const where: Prisma.UserWhereInput = {
      role: 'Student',
      ...userSearchWhere(paging.q),
      ...(instructorId ? { groupsMember: { some: { instructorId } } } : {}),
      ...(ungrouped ? { groupsMember: { none: {} } } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: { ...studentBaseSelect, ...studentGroupsSelect },
        orderBy,
        skip: paging.skip,
        take: paging.take,
      }),
      prisma.user.count({ where }),
    ]);

    res.json(
      pagedResult(
        rows.map(({ groupsMember, ...student }) => ({
          ...student,
          instructors: groupByInstructor({ groupsMember }),
        })),
        total,
        paging,
      ),
    );
  }),
);

router.get(
  '/students/:studentId',
  asyncHandler(async (req, res) => {
    const parsedStudentId = routeIdSchema.safeParse(req.params.studentId);
    if (!parsedStudentId.success) throw badRequest('شناسه دانشجو نامعتبر است');
    const student = await prisma.user.findFirst({
      where: { id: parsedStudentId.data, role: 'Student' },
      select: {
        ...studentBaseSelect,
        ...studentGroupsSelect,
        _count: { select: { attempts: true } },
      },
    });
    if (!student) throw notFound('دانشجو پیدا نشد');

    const { groupsMember, _count, ...rest } = student;
    res.json({
      ...rest,
      attemptsCount: _count.attempts,
      instructors: groupByInstructor({ groupsMember }),
    });
  }),
);

export default router;
