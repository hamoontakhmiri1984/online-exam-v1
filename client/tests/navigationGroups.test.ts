import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { Role } from '../src/api/authApi';
import {
  compactNavigationItems,
  groupNavigationItems,
  navigationGroupLabel,
  navigationItems,
  sortRoleNavigationItems,
} from '../src/components/AppLayout/navigationItems';
import Card from '../src/components/Card/Card';
import PageHeader from '../src/components/PageHeader/PageHeader';
import StatCard from '../src/components/StatCard/StatCard';
import StatusBadge from '../src/components/StatusBadge/StatusBadge';

const forRole = (role: Role) =>
  navigationItems.filter((item) => item.roles.includes(role));

test('SuperAdmin menu is split into ordered groups under small headings', () => {
  const sections = groupNavigationItems(forRole('SuperAdmin'));
  assert.deepEqual(
    sections.map((s) => s.group),
    [undefined, 'requests', 'education', 'content', 'finance', 'system']
  );
  assert.deepEqual(
    sections.map((s) => s.items.map((i) => i.to)),
    [
      ['/workspace', '/reports'],
      ['/instructor-approvals', '/group-approvals', '/support'],
      ['/instructors', '/instructor-students', '/exams'],
      ['/categories', '/blog-posts', '/site-content'],
      ['/subscriptions', '/payments'],
      ['/admin-events', '/settings'],
    ]
  );
  assert.deepEqual(navigationGroupLabel, {
    requests: 'درخواست‌ها و رسیدگی',
    education: 'مدیریت آموزشی',
    content: 'مدیریت محتوا',
    finance: 'امور مالی',
    system: 'مدیریت سامانه',
  });
});

test('teacher and group approval destinations use distinct icons', () => {
  const teacherApproval = navigationItems.find((item) => item.to === '/instructor-approvals');
  const groupApproval = navigationItems.find((item) => item.to === '/group-approvals');

  assert.ok(teacherApproval);
  assert.ok(groupApproval);
  assert.notEqual(teacherApproval.icon, groupApproval.icon);
});

test('collapsed navigation keeps every destination and its icon for all roles', () => {
  for (const role of ['SuperAdmin', 'Instructor', 'Student'] as const) {
    const visible = forRole(role);
    const compact = compactNavigationItems(groupNavigationItems(visible));

    assert.deepEqual(
      compact.map((item) => ({ to: item.to, icon: item.icon })),
      visible.map((item) => ({ to: item.to, icon: item.icon }))
    );
    assert.ok(compact.every((item) => Boolean(item.icon)));
  }
});

test('Instructor and Student menus stay one flat section without headings', () => {
  for (const role of ['Instructor', 'Student'] as const) {
    const sections = groupNavigationItems(forRole(role));
    assert.equal(sections.length, 1);
    assert.equal(sections[0].group, undefined);
  }
});

test('every role sees each route at most once, and exactly one settings entry', () => {
  for (const role of ['SuperAdmin', 'Instructor', 'Student'] as const) {
    const paths = forRole(role).map((i) => i.to);
    assert.equal(new Set(paths).size, paths.length);
    assert.equal(paths.filter((p) => p === '/settings').length, 1);
  }
});

test('shared panel components render the expected markup', () => {
  const stat = renderToString(
    createElement(StatCard, { label: 'مدرس‌ها', value: 7, hint: '۳۰ روز اخیر' })
  );
  assert.match(stat, /مدرس‌ها/);
  assert.match(stat, /۷/);
  assert.match(stat, /۳۰ روز اخیر/);

  const header = renderToString(
    createElement(
      PageHeader,
      { title: 'مدرس‌ها', description: 'فهرست مدرس‌ها', actions: createElement('button', null, 'افزودن') }
    )
  );
  assert.match(header, /<h1[^>]*>مدرس‌ها<\/h1>/);
  assert.match(header, /فهرست مدرس‌ها/);
  assert.match(header, /افزودن/);

  const badge = renderToString(createElement(StatusBadge, { tone: 'success' }, 'فعال'));
  assert.match(badge, /فعال/);
  assert.match(badge, /rounded-full/);

  assert.match(renderToString(createElement(Card, null, 'x')), /p-6/);
  assert.doesNotMatch(
    renderToString(createElement(Card, { padded: false }, 'x')),
    /p-6/
  );
});

test('Instructor and Student navigation keep support as the final destination', () => {
  const instructor = sortRoleNavigationItems(forRole('Instructor'), 'Instructor');
  const student = sortRoleNavigationItems(forRole('Student'), 'Student');

  assert.equal(instructor[0].to, '/workspace');
  assert.equal(instructor.at(-1)?.to, '/support');
  assert.equal(student[0].to, '/dashboard');
  assert.equal(student.at(-1)?.to, '/support');
});
