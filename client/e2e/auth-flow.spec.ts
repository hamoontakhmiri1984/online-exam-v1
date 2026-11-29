import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const kind of ['phone', 'email'] as const) test(`signup ${kind}: validation, OTP paste and session entry`, async ({ page }) => {
  const identifier = kind === 'phone' ? '09123456789' : 'student@example.test';
  let verified = false;
  let registrations = 0;
  let attempts = 0;
  const user = { id: 'student', role: 'Student', username: 'student', name: null, onboardingCompleted: true };
  await page.route('http://127.0.0.1:4109/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let status = 200;
    let body: unknown = [];
    if (path === '/auth/refresh') { status = verified ? 200 : 401; body = verified ? { accessToken: 'test-token' } : { error: 'نشست موجود نیست' }; }
    if (path === '/auth/me') body = user;
    if (path === '/auth/entry') body = { identifier, next: 'signup' };
    if (path === '/auth/register') {
      registrations++;
      const data = route.request().postDataJSON();
      expect(data.identifier).toBe(identifier);
      expect(data.role).toBe('Student');
      expect(data.name).toBeUndefined();
      if (kind === 'phone') expect(data.password).toBeUndefined();
      else expect(data.password).toBe('StrongPass123!');
      body = { identifier };
    }
    if (path === '/auth/otp/verify') {
      attempts++;
      const data = route.request().postDataJSON();
      expect(data.purpose).toBe('REGISTER');
      if (data.code !== '123456') { status = 400; body = { error: 'کد تأیید نادرست است' }; }
      else { verified = true; body = { user, accessToken: 'test-token' }; }
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await expect(page.locator('#login-identifier')).toBeFocused();
  await page.getByRole('textbox', { name: 'شماره تماس یا پست الکترونیکی' }).fill(identifier);
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await page.getByRole('button', { name: /من دانشجو هستم/ }).click();
  await expect(page.getByRole('button', { name: /من دانشجو هستم/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  if (kind === 'email') {
    await page.locator('#signup-password').fill('StrongPass123!');
    await page.getByRole('button', { name: 'دریافت کد تأیید ایمیل' }).click();
  }
  const first = page.getByRole('textbox', { name: 'رقم 1 کد تأیید', exact: true });
  await expect(first).toBeVisible();
  // Dispatch the browser paste event to exercise the component's actual paste handler.
  async function paste(code: string) {
    await first.evaluate((input, text) => { const data = new DataTransfer(); data.setData('text', text); input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true })); }, code);
  }
  await paste('000000');
  await expect(page.getByText('کد تأیید نادرست است', { exact: true })).toBeVisible();
  expect(verified).toBe(false);
  await paste('۱۲۳۴۵۶');
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(registrations).toBe(1);
  expect(attempts).toBe(2);
});

test('empty login identifier remains visually clean after Continue', async ({ page }) => {
  let entryRequests = 0;
  await page.route('http://127.0.0.1:4109/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/refresh') {
      await route.fulfill({ status: 401, json: { error: 'نشست موجود نیست' } });
    } else if (path === '/auth/entry') {
      entryRequests += 1;
      await route.fulfill({ json: { identifier: 'student@example.test', next: 'password' } });
    } else {
      await route.fulfill({ status: 503, json: { error: 'درخواست غیرمنتظره' } });
    }
  });

  await page.goto('/login');
  const identifier = page.locator('#login-identifier');
  await expect(identifier).toBeVisible();
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();

  await expect(identifier).toBeFocused();
  await expect(page.locator('#login-identifier-error')).toHaveCount(0);
  await expect(identifier).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('label[for="login-identifier"]')).not.toHaveCSS('color', 'rgb(220, 38, 38)');
  expect(entryRequests).toBe(0);
});

for (const dark of [false, true]) test(`login accessibility: ${dark ? 'dark' : 'light'}`, async ({ page }) => {
  await page.addInitScript(dark => localStorage.setItem('theme', dark ? 'dark' : 'light'), dark);
  await page.route('http://127.0.0.1:4109/**', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' }));
  await page.goto('/login');
  await expect(page.locator('#login-identifier')).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations).toEqual([]);
});

const adminUser = {
  id: 'admin',
  role: 'SuperAdmin',
  name: 'کاربر ارشد',
  onboardingCompleted: true,
};

test('password login opens the admin workspace during a pending refresh', async ({ page }) => {
  let releaseRefresh!: () => void;
  const pendingRefresh = new Promise<void>(resolve => { releaseRefresh = resolve; });
  await page.route('http://127.0.0.1:4109/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/refresh') {
      await pendingRefresh;
      // The client aborts this request when the password is submitted.
      await route.fulfill({ status: 401, json: { error: 'نشست موجود نیست' } }).catch(() => {});
    } else if (path === '/auth/entry') {
      await route.fulfill({ json: { identifier: 'admin@example.test', next: 'password' } });
    } else if (path === '/auth/login/password') {
      await route.fulfill({ json: { accessToken: 'new-login-token', user: adminUser } });
    } else if (path === '/auth/me') {
      await route.fulfill({ json: adminUser });
    } else {
      await route.fulfill({ status: 503, json: { error: 'سرویس موقتاً در دسترس نیست' } });
    }
  });

  try {
    // A tab that already signed in restores its session on load, which is the pending-refresh case under test.
    await page.addInitScript(() => window.sessionStorage.setItem('exam-active-login-this-tab', '1'));
    const refreshStarted = page.waitForRequest(request => request.url().endsWith('/auth/refresh'));
    await page.goto('/login');
    await refreshStarted;
    await page.locator('#login-identifier').fill('admin@example.test');
    await page.getByRole('button', { name: 'ادامه', exact: true }).click();
    await page.locator('#login-password').fill('ExamplePassword123');
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    await expect(page).toHaveURL(/\/workspace$/);
    await expect(page.getByRole('heading', { name: adminUser.name })).toBeVisible();
  } finally {
    releaseRefresh();
  }
});

test('automatic session recovery opens the workspace after a temporary outage', async ({ page }) => {
  let attempts = 0;
  await page.route('http://127.0.0.1:4109/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/refresh' && ++attempts > 4) {
      await route.fulfill({ json: { accessToken: 'restored-token' } });
    } else if (path === '/auth/me') {
      await route.fulfill({ json: adminUser });
    } else {
      await route.fulfill({ status: 503, json: { error: 'سرویس موقتاً در دسترس نیست' } });
    }
  });

  await page.goto('/workspace');
  await expect(page.getByRole('heading', { name: 'در حال اتصال مجدد…' })).toBeVisible();
  await expect(page.getByRole('heading', { name: adminUser.name })).toBeVisible({ timeout: 12_000 });
});

for (const priorSend of [true, false]) {
  test(`login OTP displays a retry timer and restores sending (prior send: ${priorSend})`, async ({ page }) => {
    const identifier = 'student@example.test';
    const acceptedBeforeLimit = priorSend ? 5 : 0;
    let attempts = 0;

    await page.clock.install();
    await page.route('http://127.0.0.1:4109/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/auth/entry') {
        return route.fulfill({ json: { identifier, next: 'otp' } });
      }
      if (path === '/auth/otp/request') {
        attempts += 1;
        if (attempts === acceptedBeforeLimit + 1) {
          return route.fulfill({
            status: 429,
            json: { error: 'برای درخواست دوبارهٔ کد صبر کنید.', retryAfterSeconds: 6 },
          });
        }
        return route.fulfill({ json: {} });
      }
      return route.fulfill({ status: 401, json: {} });
    });

    await page.goto('/login');
    await page.getByRole('textbox', { name: 'شماره تماس یا پست الکترونیکی' }).fill(identifier);
    await page.getByRole('button', { name: 'ادامه', exact: true }).click();
    if (priorSend) {
      const resend = page.getByRole('button', { name: 'ارسال مجدد کد', exact: true });
      for (let attempt = 2; attempt <= 6; attempt += 1) {
        await expect(resend).toBeEnabled();
        await resend.click();
      }
    }
    const waiting = page.getByRole('button', { name: /ارسال مجدد در/ });
    await expect(waiting).toBeDisabled();
    await expect(waiting).toContainText(/00:0[56]/);
    const before = await waiting.innerText();
    await page.clock.runFor(2000);
    await expect(waiting).not.toHaveText(before);
    expect(attempts).toBe(acceptedBeforeLimit + 1);

    await page.clock.runFor(6000);
    const send = page.getByRole('button', {
      name: priorSend ? 'ارسال مجدد کد' : 'ارسال کد تأیید', exact: true,
    });
    await expect(send).toBeEnabled();
    await send.click();
    await expect.poll(() => attempts).toBe(acceptedBeforeLimit + 2);
  });
}

for (const method of ['password', 'otp'] as const) {
  test(`login ${method} stays busy while signing in and allows retry after an error`, async ({ page }) => {
    const identifier = '09123456789';
    const loginPath = method === 'password' ? '/auth/login/password' : '/auth/otp/verify';
    const errorMessage = 'اطلاعات ورود نادرست است';
    let attempts = 0;
    let finishAttempt = () => {};
    let attemptPending = new Promise<void>(resolve => { finishAttempt = resolve; });

    await page.route('http://127.0.0.1:4109/**', async route => {
      switch (new URL(route.request().url()).pathname) {
        case '/auth/entry': return route.fulfill({ json: { identifier, next: method } });
        case '/auth/otp/request': return route.fulfill({ json: {} });
        case loginPath: {
          attempts += 1;
          await attemptPending;
          return attempts === 1
            ? route.fulfill({ status: 400, json: { error: errorMessage } })
            : route.fulfill({ json: { accessToken: 'fixture-token', user: adminUser } });
        }
        case '/auth/me': return route.fulfill({ json: adminUser });
        case '/auth/refresh': return route.fulfill({ status: 401, json: {} });
        default: return route.fulfill({ status: 503, json: {} });
      }
    });

    await page.goto('/login');
    await page.locator('#login-identifier').fill(identifier);
    await page.getByRole('button', { name: 'ادامه', exact: true }).click();
    const submit = page.getByRole('button', {
      name: method === 'password' ? 'ورود' : 'تأیید و ورود', exact: true,
    });

    async function enterCredentials() {
      if (method === 'password') {
        await page.locator('#login-password').fill('ExamplePassword123');
        await submit.click();
      } else {
        const first = page.getByRole('textbox', { name: 'رقم 1 کد تأیید', exact: true });
        await first.evaluate(input => {
          const clipboard = new DataTransfer();
          clipboard.setData('text', '123456');
          input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true }));
        });
      }
    }

    const busy = page.getByRole('button', { name: 'در حال ورود…', exact: true });
    let releaseWorkspace = () => {};
    const workspacePending = new Promise<void>(resolve => { releaseWorkspace = resolve; });
    const workspaceModule = '**/src/pages/WorkspacePage/WorkspacePage.tsx*';
    await page.route(workspaceModule, async route => {
      await workspacePending;
      await route.continue();
    });
    try {
      await enterCredentials();
      await expect(busy).toBeDisabled();
      await expect(busy).toHaveCSS('opacity', /^0\.[1-9][0-9]*$/);
      finishAttempt();
      await expect(page.getByText(errorMessage, { exact: true })).toBeVisible();
      await expect(submit).toBeVisible();
      if (method === 'password') await expect(submit).toBeEnabled();

      attemptPending = new Promise<void>(resolve => { finishAttempt = resolve; });
      await enterCredentials();
      await expect(busy).toBeDisabled();
      const workspaceRequested = page.waitForRequest(workspaceModule);
      finishAttempt();
      await workspaceRequested;
      await expect(busy).toBeDisabled();
      releaseWorkspace();
      await expect(page.getByRole('heading', { name: adminUser.name })).toBeVisible();
      expect(attempts).toBe(2);
    } finally {
      finishAttempt();
      releaseWorkspace();
    }
  });
}


test('password login keeps error text above the field, never below it', async ({ page }) => {
  let passwordLoginAttempts = 0;
  const errorMessage = 'اطلاعات ورود نادرست است';

  await page.route('http://127.0.0.1:4109/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/refresh') {
      await route.fulfill({ status: 401, json: { error: 'نشست موجود نیست' } });
    } else if (path === '/auth/entry') {
      await route.fulfill({ json: { identifier: 'student@example.test', next: 'password' } });
    } else if (path === '/auth/login/password') {
      passwordLoginAttempts += 1;
      await route.fulfill({ status: 400, json: { error: errorMessage } });
    } else {
      await route.fulfill({ status: 503, json: { error: 'درخواست غیرمنتظره' } });
    }
  });

  await page.goto('/login');
  await page.locator('#login-identifier').fill('student@example.test');
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();

  const password = page.locator('#login-password');
  await expect(password).toBeVisible();
  await expect(page.locator('#login-password-error')).toHaveCount(0);

  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  await expect(page.locator('#login-password-error')).toHaveCount(0);
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  await expect(password).not.toHaveCSS('border-top-color', 'rgb(248, 113, 113)');

  await password.fill('WrongPassword123');
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  const error = page.locator('#login-password-error');
  await expect(error).toHaveRole('alert');
  await expect(error).toHaveText(errorMessage);
  await expect(password).toHaveAttribute('aria-describedby', 'login-password-error');
  const errorIsBeforeField = await error.evaluate((element) => {
    const field = document.querySelector('#login-password');
    return Boolean(field && (element.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(errorIsBeforeField).toBe(true);
  expect(passwordLoginAttempts).toBe(1);
});
