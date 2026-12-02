import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const layout = readFileSync('src/components/AppLayout/AppLayout.tsx', 'utf8');
const sidebar = readFileSync('src/components/AppLayout/SideBar.tsx', 'utf8');
const admin = readFileSync('src/pages/DashboardPage/admin/AdminDashboard.tsx', 'utf8');
const dashboard = readFileSync('src/pages/DashboardPage/DashboardPage.tsx', 'utf8');
const statsCards = readFileSync('src/pages/DashboardPage/components/StatsCards.tsx', 'utf8');
const groupLessons = readFileSync('src/pages/GroupLessonsPage/GroupLessonsPage.tsx', 'utf8');
const sessionListItem = readFileSync('src/pages/GroupLessonsPage/components/SessionListItem.tsx', 'utf8');
const sessionForm = readFileSync('src/pages/GroupLessonsPage/components/SessionFormModal.tsx', 'utf8');
const modal = readFileSync('src/components/Modal/Modal.tsx', 'utf8');

test('dashboard shell is viewport-bound and cannot scroll as a whole', () => {
  assert.match(layout, /glass-app-shell[^\x60]*h-dvh overflow-hidden/);
  assert.match(layout, /flex h-full min-h-0 flex-col/);
  assert.match(layout, /flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden/);
});

test('active tab content owns the vertical scroll; header and tabs remain outside it', () => {
  assert.match(layout, /data-testid="panel-scroll-region"[^>]*overflow-y-auto/);
  const scrollRegion = layout.indexOf('data-testid="panel-scroll-region"');
  assert.ok(layout.indexOf('<Header') < scrollRegion);
  assert.ok(layout.indexOf('panel-internal-tabs') < scrollRegion);
  assert.ok(layout.indexOf('{children}', scrollRegion) > scrollRegion);
});

test('sidebar is height constrained and navigation remains accessible on short screens', () => {
  assert.match(sidebar, /h-dvh w-72 min-h-0/);
  assert.match(sidebar, /sidebar-navigation[^"]*overflow-y-auto/);
  assert.match(sidebar, /flex shrink-0 items-center rounded-xl/);
});

test('dashboard local reload does not call browser-wide reload', () => {
  assert.match(admin, /onClick=\{\(\) => refetch\(\)\}/);
  assert.match(admin, /بارگذاری مجدد/);
  assert.doesNotMatch(admin, /location\.reload\(/);
});

test('unavailable session screen allows direct login instead of trapping users', () => {
  const screen = readFileSync('src/components/SessionStatus/SessionUnavailable.tsx', 'utf8');
  assert.match(screen, /to="\/login"/);
  assert.match(screen, /> تلاش مجدد\s*<\/button>/);
  assert.match(screen, /> ورود\s*<\/Link>/);
});


test('protected route changes keep the shared app shell mounted', () => {
  const routes = readFileSync('src/routes/RouteTable.tsx', 'utf8');
  assert.match(routes, /<Outlet \/>/);
  assert.match(routes, /<AppLayout title="پنل">/);
  assert.match(routes, /<Suspense fallback={<RouteFallback compact \/>}>/);
  assert.match(layout, /AppLayoutTitleContext/);
  assert.match(layout, /data-testid="app-layout-shell"/);
});

test('notifications are shared across routes and refreshed only when stale or requested', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const notifications = readFileSync('src/hooks/useNotifications.tsx', 'utf8');
  const panel = readFileSync('src/components/AppLayout/NotificationsPanel.tsx', 'utf8');
  assert.match(app, /<NotificationsProvider>/);
  assert.match(notifications, /NOTIFICATION_STALE_MS = 30_000/);
  assert.match(notifications, /activeRequestRef/);
  assert.match(panel, /refreshIfStale\(\)/);
});


test('workspace sidebar controls stay inside the RTL drawer and preserve a logo rail when collapsed', () => {
  const header = readFileSync('src/components/AppLayout/Header.tsx', 'utf8');
  assert.match(header, /dir="rtl"/);
  assert.match(header, /باز یا بسته کردن منو/);
  assert.match(header, /md:hidden/);
  assert.match(layout, /dir="rtl" className="flex h-full/);
  assert.match(layout, /md:w-\[calc\(100%-4\.5rem\)\]/);
  assert.match(sidebar, /fixed inset-y-0 right-0/);
  assert.match(sidebar, /aria-label="جمع کردن منو"/);
  assert.match(sidebar, /باز کردن منو/);
  assert.match(sidebar, /md:w-\[4\.5rem\]/);
});


test('student dashboard fills the third stats slot with completed exams', () => {
  assert.match(dashboard, /completedExamCount=\{attempts\.filter\(\(attempt\) => attempt\.finishedAt !== null\)\.length\}/);
  assert.match(statsCards, /label="آزمون‌های تکمیل‌شده"/);
  assert.match(statsCards, /CheckCircle2/);
  assert.match(statsCards, /showStudentCount \?/);
});


test('time picker keeps hover feedback on one outer frame only', () => {
  const timePicker = readFileSync('src/components/TimePicker/TimePicker.tsx', 'utf8');
  assert.match(timePicker, /hover:border-violet-200/);
  assert.doesNotMatch(timePicker, /focus-within:ring-2/);
  assert.match(timePicker, /has-\[input:focus-visible\]:ring-2/);
  assert.match(timePicker, /border-0 bg-transparent[^"]*ring-0 focus:border-0/);
});


test('group lessons use the shared page header and never show empty state beside sessions', () => {
  assert.match(groupLessons, /<LearningPageLayout/);
  assert.match(groupLessons, /eyebrow="مدیریت محتوای آموزشی"/);
  assert.match(groupLessons, /title={group\.name}/);
  assert.match(
    groupLessons,
    /sessions\.length === 0 \? \([\s\S]*?<EmptyState[\s\S]*?: \([\s\S]*?<SessionListItem/
  );
  assert.match(groupLessons, /SessionPlayer session={activeSession \?\? sessions\[0\]}/);
  assert.doesNotMatch(groupLessons, /<EmptyState[\s\S]*?<SessionListItem[\s\S]*?<EmptyState/);
});

test('lesson cards expose selection state and distinct edit/delete actions', () => {
  assert.match(sessionListItem, /aria-current={isActive \? 'true' : undefined}/);
  assert.match(sessionListItem, /پخش جلسه/);
  assert.match(sessionListItem, /ویرایش \$\{session\.title\}/);
  assert.match(sessionListItem, /حذف \$\{session\.title\}/);
  assert.match(sessionListItem, /session\.attachments\.length/);
});

test('lesson form keeps link and upload flows, optional PDF attachments, and safe submit states', () => {
  assert.match(sessionForm, /onVideoTypeChange\('link'\)/);
  assert.match(sessionForm, /onVideoTypeChange\('upload'\)/);
  assert.match(sessionForm, /accept="video\/\*"/);
  assert.match(sessionForm, /accept="application\/pdf"/);
  assert.match(sessionForm, /onRemoveAttachment\(index\)/);
  assert.ok(sessionForm.includes('const uploadBusy = isUploading || isUploadingAttachment || isSubmitting;'));
  assert.ok(sessionForm.includes('disabled={uploadBusy}'));
});


test('lesson modal locks page scrolling and keeps only its content area scrollable', () => {
  assert.match(modal, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(modal, /document\.documentElement\.style\.overflow = 'hidden'/);
  assert.match(modal, /previousBodyOverflow/);
  assert.match(modal, /min-h-0 flex-1 overflow-hidden/);
  assert.match(sessionForm, /overflow-y-auto overscroll-contain/);
  assert.match(sessionForm, /scrollBody/);
  assert.match(sessionForm, /<header className="flex shrink-0/);
  assert.match(sessionForm, /<footer className="flex shrink-0/);
});

test('lesson form uses a compact responsive layout to avoid unnecessary scrolling', () => {
  assert.match(sessionForm, /flex h-full min-h-0 flex-col/);
  assert.ok(sessionForm.includes('rows={3}'));
  assert.match(sessionForm, /min-h-11 w-full/);
  assert.ok(sessionForm.includes('افزودن فایل PDF'));
});


test('lesson page prioritizes the selected player before a compact session list', () => {
  const player = groupLessons.indexOf('<SessionPlayer session={activeSession ?? sessions[0]} />');
  const list = groupLessons.indexOf('aria-label="فهرست جلسات درس"');
  assert.ok(player >= 0 && list > player);
  assert.match(groupLessons, /grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2/);
});

test('lesson form is presented in a centered modal with an independently scrollable body', () => {
  assert.match(modal, /hideCloseButton\?: boolean/);
  assert.match(modal, /h-\[min\(44rem,calc\(100dvh-2rem\)\)\]/);
  assert.match(modal, /overflow-hidden px-4 pb-4 sm:px-5 sm:pb-5/);
  assert.ok(sessionForm.includes('wide'));
  assert.ok(sessionForm.includes('scrollBody'));
  assert.match(sessionForm, /overflow-y-auto overscroll-contain/);
  assert.match(sessionForm, /<footer className="flex shrink-0/);
});