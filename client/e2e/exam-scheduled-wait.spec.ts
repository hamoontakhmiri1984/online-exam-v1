import { expect, test } from '@playwright/test';

test('scheduled exam waits without manual refresh and opens automatically when questions are released', async ({ page }) => {
  await page.clock.install();

  const scheduledAt = new Date(Date.now() + 6000).toISOString();
  let questionCountRequests = 0;

  await page.route('http://127.0.0.1:4109/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    let status = 200;
    let body: unknown = {};

    if (pathname === '/auth/refresh') {
      body = { accessToken: 'student-token' };
    } else if (pathname === '/auth/me') {
      body = {
        id: 'student',
        role: 'Student',
        name: 'دانشجو',
        onboardingCompleted: true,
      };
    } else if (pathname === '/exams/scheduled-exam') {
      body = {
        id: 'scheduled-exam',
        title: 'آزمون زمان‌بندی‌شده',
        category: 'General',
        groupIds: [],
        date: scheduledAt,
        durationMinutes: 10,
        status: 'upcoming',
        participants: 1,
        allowReview: true,
      };
    } else if (pathname === '/exams/scheduled-exam/questions/count') {
      questionCountRequests += 1;
      body = { count: questionCountRequests >= 4 ? 1 : 0 };
    } else {
      status = 404;
      body = { error: 'not found' };
    }

    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });

  await page.goto('/exams/scheduled-exam/take');

  await expect(page.getByRole('timer', { name: 'زمان باقی‌مانده تا شروع آزمون' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'بررسی مجدد' })).toHaveCount(0);

  // The scheduled time passes while the question count is still withheld.
  await page.clock.runFor(7000);
  await expect(
    page.getByText(/زمان شروع آزمون رسیده است؛ سؤال‌ها به‌صورت خودکار دریافت می‌شوند/),
  ).toBeVisible();
  expect(questionCountRequests).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('button', { name: 'بررسی مجدد' })).toHaveCount(0);

  // The next automatic poll reveals the questions and opens the intro screen.
  await page.clock.runFor(5000);
  await expect(
    page.getByRole('heading', { name: 'آزمون زمان‌بندی‌شده' }),
  ).toBeVisible();
  await expect(
    page.getByText('قبل از شروع، این نکات رو حتماً بخون'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'شروع آزمون', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'بررسی مجدد' })).toHaveCount(0);
});
