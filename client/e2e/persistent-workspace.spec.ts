import { expect, test } from '@playwright/test';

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
    let documentNavigations = 0;

    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) documentNavigations += 1;
    });

    await page.route('http://127.0.0.1:4109/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/auth/refresh') {
        return route.fulfill({ json: { accessToken: 'persistent-shell-token' } });
      }
      if (path === '/auth/me') {
        return route.fulfill({ json: user });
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

    const marker = `persistent-${scenario.role}`;
    await shell.evaluate((element, value) => element.setAttribute('data-persistence-probe', value), marker);
    const navigationCountAfterInitialLoad = documentNavigations;
    const navigation = page.getByRole('navigation', { name: 'منوی اصلی' });

    if (scenario.role === 'SuperAdmin') {
      await navigation.getByRole('button', { name: 'مدیریت آموزشی', exact: true }).click();
    }
    await navigation.getByRole('link', { name: scenario.destinationLabel, exact: true }).click();

    await expect(page).toHaveURL(scenario.destinationPath);
    await expect(shell).toHaveAttribute('data-persistence-probe', marker);
    await page.getByRole('button', { name: 'نمایش اعلان‌ها' }).click();
    await expect(page.getByRole('dialog', { name: 'اعلان‌ها' })).toBeVisible();
    expect(notificationRequests).toBe(1);
    expect(documentNavigations).toBe(navigationCountAfterInitialLoad);
  });
}
