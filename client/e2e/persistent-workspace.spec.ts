import { expect, test } from '@playwright/test';
import { dashboardSummaryFixture } from './dashboardSummary.fixture';

const scenarios = [
  {
    role: 'Instructor',
    startPath: '/workspace',
    destinationPath: /\/groups$/,
    destinationLabel: 'گروه‌ها',
  },
  {
    role: 'Student',
    startPath: '/dashboard',
    destinationPath: /\/exams$/,
    destinationLabel: 'آزمون‌ها',
  },
  {
    role: 'SuperAdmin',
    startPath: '/workspace',
    destinationPath: /\/instructors$/,
    destinationLabel: 'مدرس‌ها',
  },
] as const;

for (const scenario of scenarios) {
  test(`${scenario.role} navigation keeps the app shell and notification request stable`, async ({ page }) => {
    const user = {
      id: `persistent-${scenario.role.toLowerCase()}`,
      role: scenario.role,
      name: 'کاربر آزمایشی',
      username: 'test-user',
      onboardingCompleted: true,
      approvalStatus: 'Approved',
    };
    let notificationRequests = 0;
    let documentRequests = 0;

    page.on('request', request => {
      if (request.isNavigationRequest() && request.resourceType() === 'document') {
        documentRequests += 1;
      }
    });

    await page.route('http://127.0.0.1:4109/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/auth/refresh') {
        return route.fulfill({ json: { accessToken: 'persistent-shell-token' } });
      }
      if (path === '/auth/me') {
        return route.fulfill({ json: user });
      }
      if (path === '/exams/dashboard-attempts') {
        return route.fulfill({ json: dashboardSummaryFixture });
      }
      if (path === '/notifications') {
        notificationRequests += 1;
        return route.fulfill({ json: [] });
      }
      if (path === '/admin/dashboard') {
        return route.fulfill({ status: 503, json: { error: 'fixture unavailable' } });
      }
      return route.fulfill({ json: [] });
    });

    await page.goto(scenario.startPath);
    const shell = page.getByTestId('app-layout-shell');
    await expect(shell).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'منوی اصلی' })).toBeVisible();
    await expect.poll(() => notificationRequests).toBe(1);

    const notificationsToggle = page.getByRole('button', { name: 'نمایش اعلان‌ها' });
    await notificationsToggle.click();
    await expect(page.getByRole('dialog', { name: 'اعلان‌ها' })).toBeVisible();
    expect(notificationRequests).toBe(1);
    await notificationsToggle.click();
    await expect(page.getByRole('dialog', { name: 'اعلان‌ها' })).toBeHidden();

    const marker = `persistent-${scenario.role}`;
    await shell.evaluate((element, value) => element.setAttribute('data-persistence-probe', value), marker);
    const documentRequestCountAfterInitialLoad = documentRequests;
    const navigation = page.getByRole('navigation', { name: 'منوی اصلی' });
    const sidebarFrame = page.locator('aside.admin-sidebar');
    const collapseToggle = sidebarFrame.getByRole('button', { name: 'جمع کردن منو' });

    await expect(collapseToggle).toBeVisible();
    await expect(collapseToggle).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => {
      const [sidebarBox, mainBox, shellBox] = await Promise.all([
        sidebarFrame.boundingBox(),
        page.locator('main').boundingBox(),
        shell.boundingBox(),
      ]);
      if (!sidebarBox || !mainBox || !shellBox) return false;
      return Math.abs(sidebarBox.x + sidebarBox.width - (shellBox.x + shellBox.width)) < 1 &&
        Math.abs(mainBox.x + mainBox.width - sidebarBox.x) < 1;
    }).toBe(true);

    await collapseToggle.click();
    const compactNavigation = sidebarFrame.getByRole('navigation', { name: 'منوی اصلی' });
    await expect(compactNavigation).toBeVisible();
    await expect(
      compactNavigation.getByRole('link', { name: scenario.destinationLabel, exact: true })
    ).toBeVisible();

    const reopenToggle = sidebarFrame.getByRole('button', { name: 'باز کردن منو' });
    await expect(reopenToggle).toBeVisible();
    await expect.poll(() => sidebarFrame.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(64);
    await expect.poll(() => sidebarFrame.evaluate(el => el.getBoundingClientRect().width)).toBeLessThan(90);
    await reopenToggle.click();
    await expect.poll(() => sidebarFrame.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(200);

    if (scenario.role === 'SuperAdmin') {
      await navigation.getByRole('button', { name: 'مدیریت آموزشی', exact: true }).click();
    }
    await navigation.getByRole('link', { name: scenario.destinationLabel, exact: true }).click();

    await expect(page).toHaveURL(scenario.destinationPath);
    await expect(shell).toHaveAttribute('data-persistence-probe', marker);
    await expect(page.getByRole('button', { name: 'نمایش اعلان‌ها' })).toBeVisible();
    expect(notificationRequests).toBe(1);
    expect(documentRequests).toBe(documentRequestCountAfterInitialLoad);
  });
}


test('mobile menu button opens the navigation drawer from the right', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = {
    id: 'persistent-mobile-student',
    role: 'Student',
    name: 'دانشجوی نمونه',
    username: 'student',
    onboardingCompleted: true,
  };
  await page.route('http://127.0.0.1:4109/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/refresh') {
      return route.fulfill({ json: { accessToken: 'mobile-menu-token' } });
    }
    if (path === '/auth/me') {
      return route.fulfill({ json: user });
    }
    if (path === '/exams/dashboard-attempts') {
      return route.fulfill({ json: dashboardSummaryFixture });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto('/dashboard');
  const menuToggle = page.getByRole('button', { name: 'باز یا بسته کردن منو' });
  const sidebar = page.locator('.role-sidebar--executive');
  const shell = page.getByTestId('app-layout-shell');

  await expect(menuToggle).toBeVisible();
  await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
  await menuToggle.click();
  await expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(async () => {
    const [sidebarRight, shellRight] = await Promise.all([
      sidebar.evaluate(el => el.getBoundingClientRect().right),
      shell.evaluate(el => el.getBoundingClientRect().right),
    ]);
    return Math.abs(sidebarRight - shellRight);
  }).toBeLessThan(1);
  await sidebar.getByRole('button', { name: 'بستن منو' }).click();
  await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => {
    const [sidebarLeft, shellRight] = await Promise.all([
      sidebar.evaluate(el => el.getBoundingClientRect().left),
      shell.evaluate(el => el.getBoundingClientRect().right),
    ]);
    return sidebarLeft - shellRight;
  }).toBeGreaterThanOrEqual(0);
});
