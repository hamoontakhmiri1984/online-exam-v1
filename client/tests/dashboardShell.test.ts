import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const layout = readFileSync('src/components/AppLayout/AppLayout.tsx', 'utf8');
const sidebar = readFileSync('src/components/AppLayout/SideBar.tsx', 'utf8');
const admin = readFileSync('src/pages/DashboardPage/admin/AdminDashboard.tsx', 'utf8');
const dashboard = readFileSync('src/pages/DashboardPage/DashboardPage.tsx', 'utf8');
const statsCards = readFileSync('src/pages/DashboardPage/components/StatsCards.tsx', 'utf8');
const timePickerStyles = readFileSync('src/components/TimePicker/TimePicker.css', 'utf8');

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
  assert.match(dashboard, /completedExamCount=\{dashboardSummary\.completedAttemptCount\}/);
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
  assert.match(timePicker, /time-picker-control/);
  assert.ok(timePickerStyles.includes('.glass-app-shell .time-picker-control input[type="text"]:not([disabled]):not([readonly]):focus-visible'));
  assert.match(timePickerStyles, /min-height: 0 !important/);
  assert.match(timePickerStyles, /border-radius: 0 !important/);
  assert.match(timePickerStyles, /box-shadow: none !important/);
});

test('member dashboard loads attempt metrics through one minimal summary request', () => {
  const data = readFileSync('src/pages/DashboardPage/useDashboardData.ts', 'utf8');
  const api = readFileSync('src/api/examAttemptApi.ts', 'utf8');
  assert.match(data, /getDashboardSummary\(\)/);
  assert.doesNotMatch(data, /getAttemptsForExams|getMyAttemptsForExams/);
  assert.match(api, /apiRequest<DashboardSummary>\('\/exams\/dashboard-attempts'\)/);
  assert.doesNotMatch(api, /DashboardAttempt/);
});
