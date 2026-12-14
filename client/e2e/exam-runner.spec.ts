import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';

for (const mobile of [false, true]) for (const temporaryFailure of [false, true]) test(`${mobile ? 'mobile' : 'desktop'} student answers survive reload and submission ${temporaryFailure ? 'retry' : 'success'}`, async ({ page }) => {
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  const now = new Date();
  const timing = { startedAt: now.toISOString(), expiresAt: new Date(+now + 600000).toISOString(), serverNow: now.toISOString() };
  let started = false;
  let answers: Record<string, number> = {};
  let revision = 0;
  let finishCount = 0;
  await page.route('http://127.0.0.1:4109/**', async route => {
    const url = new URL(route.request().url());
    let body: unknown = [];
    let status = 200;
    switch (url.pathname) {
      case '/auth/refresh': body = { accessToken: 'student-token' }; break;
      case '/auth/me': body = { id: 'student', role: 'Student', name: 'دانشجو', onboardingCompleted: true }; break;
      case '/exams/exam': body = { id: 'exam', title: 'آزمون تمرینی رابط', category: 'General', groupIds: [], date: new Date(+now - 60000).toISOString(), durationMinutes: 10, status: 'upcoming', participants: 1, allowReview: true }; break;
      case '/exams/exam/questions/count': body = { count: 1 }; break;
      case '/exams/exam/questions': body = [{ id: 'question', examId: 'exam', text: 'حاصل دو به اضافه دو؟', options: ['سه', 'چهار'] }]; break;
      case '/exams/exam/attempts/start': started = true; body = timing; break;
      case '/exams/exam/attempts/me':
        status = started ? 200 : 404;
        body = started ? { id: 'attempt', examId: 'exam', studentId: 'student', ...timing, answers, answersRevision: revision, finishedAt: null, correctCount: 0, earnedScore: 0, totalQuestions: 1, endedByTimeout: false } : { error: 'not started' }; break;
      case '/exams/exam/attempts/answers': {
        const data = route.request().postDataJSON(); answers = data.answers; revision = data.revision;
        body = { saved: true, revision }; break;
      }
      case '/exams/exam/attempts/finish':
        finishCount++;
        expect(route.request().postDataJSON().answers).toEqual({ question: 1 });
        body = { id: 'attempt', examId: 'exam', studentId: 'student', attemptNumber: 2, ...timing, answers, finishedAt: new Date().toISOString(), correctCount: 1, earnedScore: 1, totalQuestions: 1, endedByTimeout: false, resultSummary: { policy: 'HIGHEST', attemptCount: 2, selectedAttemptNumber: 1, earnedScore: 1.5, totalQuestions: 2, percentage: 75 } };
        if (temporaryFailure && finishCount === 1) { status = 503; body = { error: 'temporarily unavailable' }; }
        break;
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/exams/exam/take');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await page.getByRole('button', { name: 'بله، شروع کن', exact: true }).click();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: /چهار/ }).click();
  await expect.poll(() => answers).toEqual({ question: 1 });
  page.once('dialog', dialog => dialog.accept());
  await page.reload();
  // Re-enter the existing attempt: the server retains its original deadline.
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await page.getByRole('button', { name: 'بله، شروع کن', exact: true }).click();
  await expect(page.getByText('حاصل دو به اضافه دو؟')).toBeVisible();
  await expect(page.getByRole('button', { name: 'شروع آزمون', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /چهار/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'مرور و پایان آزمون' }).click();
  await page.getByRole('button', { name: 'ثبت نهایی و مشاهده‌ی نمره' }).click();
  if (temporaryFailure) {
    await expect(page.getByText(/ثبت نتیجه‌ی آزمون با خطا مواجه شد/)).toBeVisible();
    await page.getByRole('button', { name: 'تلاش دوباره', exact: true }).click();
  }
  await expect(page.getByText('۷۵٪')).toBeVisible();
  await expect(page.getByText('۱٫۵ امتیاز از ۲ امتیاز ممکن')).toBeVisible();
  await expect(page.getByText('بهترین نمره از ۲ تلاش')).toBeVisible();
  await expect(page.getByText('نمره از تلاش شماره ۱ انتخاب شده است')).toBeVisible();
  await expect(page.getByText('تلاش شماره ۲')).toBeVisible();
  expect(finishCount).toBe(temporaryFailure ? 2 : 1);
});

test('switching exam routes resets runner state and tab-hidden is recorded once', async ({ page }) => {
  const now = new Date();
  const timing = {
    startedAt: now.toISOString(),
    expiresAt: new Date(+now + 600000).toISOString(),
    serverNow: now.toISOString(),
  };
  const started = new Set<string>();
  const telemetryCounts: Record<string, number> = {};
  const telemetryTypes: Record<string, string[]> = {};

  await page.route('http://127.0.0.1:4109/**', async (route) => {
    const url = new URL(route.request().url());
    const examId = url.pathname.startsWith('/exams/') ? url.pathname.split('/')[2] ?? '' : '';
    let body: unknown = {};
    let status = 200;

    if (url.pathname === '/auth/refresh') {
      body = { accessToken: 'student-token' };
    } else if (url.pathname === '/auth/me') {
      body = {
        id: 'student',
        role: 'Student',
        name: 'دانشجو',
        onboardingCompleted: true,
      };
    } else if (url.pathname.startsWith('/exams/') && url.pathname.split('/').filter(Boolean).length === 2) {
      body = {
        id: examId,
        title: examId === 'exam-a' ? 'آزمون اول' : 'آزمون دوم',
        category: 'General',
        groupIds: [],
        date: new Date(+now - 60000).toISOString(),
        durationMinutes: 10,
        status: 'upcoming',
        participants: 1,
        allowReview: true,
      };
    } else if (url.pathname.endsWith('/questions/count')) {
      body = { count: 1 };
    } else if (url.pathname.endsWith('/questions')) {
      body = [
        {
          id: `${examId}-question`,
          examId,
          text: 'حاصل دو به اضافه دو؟',
          options: ['سه', 'چهار'],
        },
      ];
    } else if (url.pathname.endsWith('/attempts/start')) {
      started.add(examId);
      body = timing;
    } else if (url.pathname.endsWith('/attempts/me')) {
      if (!started.has(examId)) {
        status = 404;
        body = { error: 'not started' };
      } else {
        body = {
          id: `attempt-${examId}`,
          examId,
          studentId: 'student',
          startedAt: timing.startedAt,
          expiresAt: timing.expiresAt,
          answers: {},
          answersRevision: 0,
          finishedAt: null,
          correctCount: 0,
          earnedScore: 0,
          totalQuestions: 1,
          endedByTimeout: false,
        };
      }
    } else if (url.pathname.endsWith('/attempts/events')) {
      telemetryCounts[examId] = (telemetryCounts[examId] ?? 0) + 1;
      telemetryTypes[examId] ??= [];
      telemetryTypes[examId].push(route.request().postDataJSON().type);
      body = { recorded: true };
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

  await page.goto('/exams/exam-a/take');
  await page.getByRole('button', { name: 'شروع آزمون', exact: true }).click();
  await page.getByRole('button', { name: 'بله، شروع کن', exact: true }).click();
  await expect(page.getByText('حاصل دو به اضافه دو؟')).toBeVisible();

  // The runner may be opened in an already-fullscreen browser context.
  // Normalize to windowed mode first, then verify the explicit enter/exit flow.
  const initiallyFullscreen = await page.evaluate(() => Boolean(document.fullscreenElement));
  if (initiallyFullscreen) {
    await page.getByRole('button', { name: 'خروج از تمام‌صفحه', exact: true }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  }

  // Fullscreen is an optional UI aid; exiting it records an advisory event.
  await page.getByRole('button', { name: 'ورود به تمام‌صفحه', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(page.getByRole('button', { name: 'خروج از تمام‌صفحه', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'خروج از تمام‌صفحه', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  const expectedFullscreenExitEvents = initiallyFullscreen ? 2 : 1;
  await expect.poll(
    () => telemetryTypes['exam-a']?.filter((type) => type === 'FULLSCREEN_EXIT').length ?? 0,
  ).toBe(expectedFullscreenExitEvents);

  // The tab remains visible, but the browser window loses focus.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(
    () => telemetryTypes['exam-a']?.filter((type) => type === 'WINDOW_BLUR').length ?? 0,
  ).toBeGreaterThan(0);

  // Attempts to copy/paste the question page are blocked and logged.
  const clipboardAllowed = await page.evaluate(() => {
    const copyAllowed = document.dispatchEvent(new Event('copy', { cancelable: true }));
    const pasteAllowed = document.dispatchEvent(new Event('paste', { cancelable: true }));
    return { copyAllowed, pasteAllowed };
  });
  expect(clipboardAllowed).toEqual({ copyAllowed: false, pasteAllowed: false });
  await expect.poll(
    () => telemetryTypes['exam-a']?.filter((type) => type === 'COPY_ATTEMPT').length ?? 0,
  ).toBeGreaterThan(0);
  await expect.poll(
    () => telemetryTypes['exam-a']?.filter((type) => type === 'PASTE_ATTEMPT').length ?? 0,
  ).toBeGreaterThan(0);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect
    .poll(
      () =>
        telemetryTypes['exam-a']?.filter((type) => type === 'TAB_HIDDEN').length ??
        0,
    )
    .toBe(1);
  expect(telemetryTypes['exam-a'].filter((type) => type === 'FULLSCREEN_EXIT')).toHaveLength(expectedFullscreenExitEvents);
  expect(telemetryTypes['exam-a']).toContain('WINDOW_BLUR');
  expect(telemetryTypes['exam-a']).toContain('COPY_ATTEMPT');
  expect(telemetryTypes['exam-a']).toContain('PASTE_ATTEMPT');
  expect(telemetryTypes['exam-a']).toContain('TAB_HIDDEN');

  await page.evaluate(() => {
    window.history.pushState({}, '', '/exams/exam-b/take');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(page.getByRole('heading', { name: 'آزمون دوم' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'شروع آزمون', exact: true }),
  ).toBeVisible();
  expect(started.has('exam-b')).toBe(false);
});
