import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { dashboardSummaryFixture } from './dashboardSummary.fixture';

const viewports = [
  { name: 'desktop light', width: 1440, height: 1000, theme: 'light' },
  { name: 'mobile dark', width: 390, height: 844, theme: 'dark' },
] as const;

const members = [
  {
    role: 'Instructor',
    id: 'dashboard-instructor',
    name: 'مدرس نمونه',
    identityLabel: 'مدرس',
    primaryNavigation: 'گروه‌ها',
    statistic: 'دانشجویان',
  },
  {
    role: 'Student',
    id: 'dashboard-student',
    name: 'دانشجوی نمونه',
    identityLabel: 'دانشجو',
    primaryNavigation: 'داشبورد',
    statistic: 'آزمون‌های تکمیل‌شده',
  },
] as const;

for (const member of members) {
  for (const viewport of viewports) {
    test(`${member.role} dashboard: ${viewport.name} layout and accessibility`, async ({ page }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.addInitScript((theme) => {
        localStorage.setItem('theme', theme);
      }, viewport.theme);

      const directoryRequests: string[] = [];
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));

      await page.route('http://127.0.0.1:4109/**', async (route) => {
        const url = new URL(route.request().url());
        let body: unknown = [];

        switch (url.pathname) {
          case '/auth/refresh':
            body = { accessToken: 'role-dashboard-access-token' };
            break;
          case '/auth/me':
            body = {
              id: member.id,
              role: member.role,
              name: member.name,
              username: member.role.toLowerCase(),
              onboardingCompleted: true,
              approvalStatus: 'Approved',
            };
            break;
          case '/exams':
            body = [];
            break;
          case '/students':
            directoryRequests.push(url.pathname);
            body = [];
            break;
          case '/groups':
            body = { items: [], total: 0, page: 1, pageSize: 100 };
            break;
          case '/exams/dashboard-attempts':
            body = dashboardSummaryFixture;
            break;
          case '/notifications':
            body = [];
            break;
          default:
            body = [];
        }

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(body),
        });
      });

      await page.goto('/dashboard');

      const shell = page.getByTestId('app-layout-shell');
      const navigation = page.getByRole('navigation', { name: 'منوی اصلی' });
      await expect(shell).toBeVisible();
      await expect(navigation).toBeVisible();
      await expect(page.getByRole('heading', { name: member.name, exact: true })).toBeVisible();
      await expect(page.locator('.role-sidebar-identity-role')).toHaveText(member.identityLabel);
      await expect(navigation.getByRole('link', { name: member.primaryNavigation, exact: true })).toBeVisible();
      await expect(navigation.getByRole('link', { name: 'مدرس‌ها', exact: true })).toHaveCount(0);
      await expect(navigation.getByRole('link', { name: 'مدیریت آموزشی', exact: true })).toHaveCount(0);
      await expect(
        navigation.getByRole('button', { name: 'درخواست‌ها و رسیدگی', exact: true }),
      ).toHaveCount(0);
      await expect(navigation.locator('a[href="/reports"]')).toHaveCount(0);
      await expect(navigation.locator('a[href="/instructor-approvals"]')).toHaveCount(0);
      await expect(navigation.locator('a[href="/admin-events"]')).toHaveCount(0);
      await expect(
        page.locator('.glass-unified-stat').filter({ hasText: member.statistic }),
      ).toBeVisible();
      const recentExamsRegion = page.getByRole('region', {
        name: 'جدول آزمون‌های اخیر',
      });
      await expect(recentExamsRegion).toBeVisible();
      await expect(recentExamsRegion).toHaveAttribute('tabindex', '0');

      if (member.role === 'Student') {
        await expect(page.getByRole('textbox', { name: 'کد عضویت گروه' })).toBeVisible();
        expect(directoryRequests).toHaveLength(0);
      } else {
        await expect(page.getByRole('textbox', { name: 'کد عضویت گروه' })).toHaveCount(0);
        await expect.poll(() => directoryRequests.length).toBeGreaterThan(0);
      }

      await expect(page.getByRole('button', { name: 'نمایش اعلان‌ها' })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      expect(
        await shell.evaluate((element) => element.scrollWidth <= element.clientWidth),
      ).toBe(true);

      const accessibility = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(accessibility.violations).toEqual([]);
      expect(pageErrors).toEqual([]);

      await page.screenshot({
        path: test.info().outputPath(`${member.role.toLowerCase()}-dashboard.png`),
        fullPage: true,
      });
    });
  }
}
