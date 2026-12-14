import { test, expect } from '@playwright/test';

const teacher = {
  id: 'teacher-1',
  role: 'Instructor',
  name: 'مدرس آزمایشی',
  username: 'teacher',
  approvalStatus: 'Approved',
  onboardingCompleted: true,
};

const exam = {
  id: 'exam-1',
  title: 'آزمون زیست‌شناسی',
  category: 'زبان انگلیسی',
  groupIds: ['group-1'],
  date: '2027-01-15T09:00:00.000Z',
  durationMinutes: 45,
  status: 'draft',
  participants: 0,
  allowReview: true,
  multiAnswerScoring: 'ALL_OR_NOTHING',
  negativeMarkingPenalty: 0,
  maxAttempts: 1,
  attemptResultPolicy: 'HIGHEST',
};

const group = {
  id: 'group-1',
  name: 'گروه آزمایشی',
  category: 'زبان انگلیسی',
  instructorId: teacher.id,
  studentIds: ['student-1'],
  joinCode: 'TEST01',
};

for (const viewport of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test(`exam edit modal: shared controls and layout on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const writes: Array<Record<string, unknown>> = [];

    await page.route('http://127.0.0.1:4109/**', async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      let status = 200;
      let body: unknown = [];

      if (url.pathname === '/auth/refresh') {
        body = { accessToken: 'teacher-test-token' };
      } else if (url.pathname === '/auth/me') {
        body = teacher;
      } else if (url.pathname === '/exams' && method === 'GET') {
        body = [exam];
      } else if (url.pathname === '/groups' && method === 'GET') {
        body = { items: [group], total: 1, page: 1, pageSize: 100 };
      } else if (url.pathname === '/categories' && method === 'GET') {
        body = [{
          id: 'category-1',
          name: 'زبان انگلیسی',
          status: 'Approved',
          createdAt: '2026-12-01T10:00:00.000Z',
        }];
      } else if (url.pathname === '/exams/exam-1' && method === 'PUT') {
        const payload = route.request().postDataJSON() as Record<string, unknown>;
        writes.push(payload);
        body = {
          ...exam,
          title: payload.title,
          category: payload.category,
          groupIds: payload.groupIds,
          date: payload.scheduledAt,
          durationMinutes: payload.durationMinutes,
          allowReview: payload.allowReview,
          multiAnswerScoring: payload.multiAnswerScoring,
          negativeMarkingPenalty: payload.negativeMarkingPenalty,
          maxAttempts: payload.maxAttempts,
          attemptResultPolicy: payload.attemptResultPolicy,
        };
      }

      await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    });

    await page.goto('/exams');
    await expect(page.getByRole('heading', { name: 'آزمون‌ها' })).toBeVisible();
    await page.getByRole('button', { name: 'ویرایش آزمون' }).click();

    const dialog = page.getByRole('dialog', { name: 'ویرایش آزمون' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'بستن', exact: true })).toHaveCount(1);
    await expect(dialog.getByRole('heading', { name: 'مشخصات و زمان‌بندی' })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'قوانین آزمون' })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'گروه‌های مجاز به دیدن آزمون' })).toBeVisible();

    const grid = dialog.locator('form > div > div.grid').first();
    const groupsSection = dialog.locator('section[aria-labelledby="exam-groups-heading"]');
    const [gridBox, groupsBox] = await Promise.all([
      grid.boundingBox(),
      groupsSection.boundingBox(),
    ]);
    expect(gridBox).not.toBeNull();
    expect(groupsBox).not.toBeNull();
    expect(groupsBox!.width).toBeGreaterThanOrEqual(gridBox!.width - 1);

    if (viewport.name !== 'mobile') {
      const [coreBox, rulesBox] = await Promise.all([
        dialog.locator('section[aria-labelledby="exam-core-heading"]').boundingBox(),
        dialog.locator('section[aria-labelledby="exam-rules-heading"]').boundingBox(),
      ]);
      expect(coreBox).not.toBeNull();
      expect(rulesBox).not.toBeNull();
      expect(Math.abs(coreBox!.y - rulesBox!.y)).toBeLessThan(4);
      expect(Math.abs(coreBox!.width - rulesBox!.width)).toBeLessThan(1);
      expect(Math.abs(coreBox!.height - rulesBox!.height)).toBeLessThan(1);

      const [headingFill, saveFill] = await Promise.all([
        dialog.locator('div.ui-primary-gradient').first().evaluate((element) =>
          getComputedStyle(element).backgroundImage,
        ),
        dialog.getByRole('button', { name: 'ذخیره تغییرات' }).evaluate((element) =>
          getComputedStyle(element).backgroundImage,
        ),
      ]);
      expect(headingFill).toBe(saveFill);

      const content = dialog.locator('form > div').first();
      await expect.poll(() =>
        content.evaluate(element => element.scrollHeight <= element.clientHeight + 1),
      ).toBe(true);
    }

    const customDuration = dialog.getByRole('spinbutton', {
      name: 'مدت آزمون به دقیقه',
    });
    await expect(customDuration).toHaveValue('45');
    await customDuration.fill('50');

    const multiScoring = dialog.getByRole('combobox', {
      name: 'روش نمره‌دهی سؤال‌های چندپاسخی',
    });
    await multiScoring.click();
    await page.getByRole('option', { name: 'نمره نسبی، بدون جریمه', exact: true }).click();
    await expect(multiScoring).toHaveText('نمره نسبی، بدون جریمه');

    const negativeMarking = dialog.getByRole('combobox', {
      name: 'ضریب جریمه پاسخ اشتباه',
    });
    await negativeMarking.click();
    await page.getByRole('option', { name: 'یک‌چهارم امتیاز سؤال', exact: true }).click();
    await expect(negativeMarking).toHaveText('یک‌چهارم امتیاز سؤال');

    const maxAttempts = dialog.getByRole('combobox', {
      name: 'تعداد دفعات مجاز شرکت در آزمون',
    });
    await maxAttempts.click();
    await page.getByRole('option', { name: '۳ بار', exact: true }).click();
    await expect(maxAttempts).toHaveText('۳ بار');

    const resultPolicy = dialog.getByRole('combobox', {
      name: 'روش محاسبه نمره نهایی تلاش‌ها',
    });
    await resultPolicy.click();
    await page.getByRole('option', { name: 'آخرین تلاش', exact: true }).click();
    await expect(resultPolicy).toHaveText('آخرین تلاش');

    await expect(dialog.getByRole('checkbox', { name: 'گروه آزمایشی' })).toBeChecked();
    await expect(dialog.getByRole('button', { name: 'ذخیره تغییرات' })).toBeVisible();
    if (viewport.name === 'mobile') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const content = dialog.locator('form > div').first();
      expect(await content.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    }

    await dialog.getByRole('button', { name: 'ذخیره تغییرات' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toMatchObject({
      durationMinutes: 50,
      multiAnswerScoring: 'PARTIAL_CREDIT',
      negativeMarkingPenalty: 0.25,
      maxAttempts: 3,
      attemptResultPolicy: 'LATEST',
      groupIds: ['group-1'],
    });
    await expect(dialog).toHaveCount(0);
  });
}
