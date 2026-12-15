import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  ApiError,
  apiMultipartRequest,
  apiBlobRequest,
  buildApiUrl,
  apiRequest,
  refreshSession,
  resolveServiceBaseUrl,
  setAuthToken,
  setOnSessionExpired,
} from '../src/lib/apiClient';
import { uploadLessonAttachment, uploadLessonVideo } from '../src/api/uploadApi';

// ---------------------------------------------------------------------------
// fetch ساختگی: هر تماس ثبت می‌شود و پاسخ از روی «مسیر» تعیین می‌شود. تست‌ها
// رفتار واقعی apiClient (refresh مشترک، retry، خطاها) را می‌سنجند، نه متن سورس.
// ---------------------------------------------------------------------------
type Call = { url: string; init: RequestInit };
type Responder = (call: Call, index: number) => Response | Promise<Response> | Error;

const realFetch = globalThis.fetch;
let calls: Call[] = [];
let expiredCount = 0;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function install(responder: Responder): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { url: String(input), init };
    calls.push(call);
    const result = await responder(call, calls.length - 1);
    if (result instanceof Error) throw result;
    return result;
  }) as typeof fetch;
}

const isRefresh = (c: Call) => c.url.endsWith('/auth/refresh');
const refreshCalls = () => calls.filter(isRefresh).length;
const nonRefreshCalls = () => calls.filter((c) => !isRefresh(c));
const authOf = (c: Call) => (c.init.headers as Record<string, string> | undefined)?.Authorization;

beforeEach(() => {
  calls = [];
  expiredCount = 0;
  setAuthToken('old-token');
  setOnSessionExpired(() => {
    expiredCount += 1;
  });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  setAuthToken(null);
});

function fileForm(): FormData {
  const form = new FormData();
  form.append('video', new File(['abc'], 'a.mp4', { type: 'video/mp4' }));
  return form;
}

// ---------------------------------------------------------------------------
// بازیابی نشست (refreshSession) - هر نتیجه باید درست دسته‌بندی شود
// ---------------------------------------------------------------------------
test('refreshSession: 200 با توکن => ok', async () => {
  install(() => json(200, { accessToken: 'new' }));
  assert.deepEqual(await refreshSession(), { status: 'ok', token: 'new' });
});

test('refreshSession: 401 => expired (نشست واقعاً تمام شده)', async () => {
  install(() => json(401, { error: 'x' }));
  assert.deepEqual(await refreshSession(), { status: 'expired' });
});

test('refreshSession: 429، 5xx، خطای شبکه و پاسخ خراب => unavailable (نه expired)', async () => {
  for (const make of [
    () => json(429, {}),
    () => json(500, {}),
    () => json(503, {}),
    () => new TypeError('network down'),
    () => json(200, {}),
  ]) {
    install(make);
    assert.deepEqual(await refreshSession(), { status: 'unavailable' });
  }
});

// ---------------------------------------------------------------------------
// apiRequest (JSON) - رفتار موجود نباید با refactor تغییر کند
// ---------------------------------------------------------------------------
test('apiRequest: 401 سپس refresh موفق => یک بار retry با توکن جدید', async () => {
  install((c) => {
    if (isRefresh(c)) return json(200, { accessToken: 'fresh' });
    return authOf(c) === 'Bearer fresh' ? json(200, { ok: 1 }) : json(401, { error: 'exp' });
  });
  assert.deepEqual(await apiRequest('/exams'), { ok: 1 });
  assert.equal(refreshCalls(), 1);
  assert.equal(nonRefreshCalls().length, 2);
  assert.equal(expiredCount, 0);
});

test('apiRequest: refresh با 401 => onSessionExpired و خطای 401', async () => {
  install((c) => (isRefresh(c) ? json(401, {}) : json(401, { error: 'exp' })));
  await assert.rejects(apiRequest('/exams'), (e: unknown) => e instanceof ApiError && e.status === 401);
  assert.equal(expiredCount, 1);
});

test('apiRequest: refresh با 429/5xx/شبکه => 503 بدون logout', async () => {
  for (const refreshReply of [() => json(429, {}), () => json(500, {}), () => new TypeError('down')]) {
    expiredCount = 0;
    install((c) => (isRefresh(c) ? refreshReply() : json(401, { error: 'exp' })));
    await assert.rejects(apiRequest('/exams'), (e: unknown) => e instanceof ApiError && e.status === 503);
    assert.equal(expiredCount, 0);
  }
});

test('a password login 401 preserves the credential error and captcha flag', async () => {
  const body = { error: 'شناسه یا رمز اشتباهه', captchaRequired: true };
  install((c) => (isRefresh(c) ? json(403, {}) : json(401, body)));
  await assert.rejects(
    apiRequest('/auth/login/password', { method: 'POST' }),
    (error: unknown) =>
      error instanceof ApiError && error.status === 401 &&
      error.message === body.error &&
      (error.body as typeof body).captchaRequired === true,
  );
  assert.equal(refreshCalls(), 0);
});

test('a new credential request cancels an older session refresh', async () => {
  install(c => {
    if (!isRefresh(c)) return json(200, { accessToken: 'new-login' });
    const signal = c.init.signal!;
    return new Promise<Response>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  });
  const refresh = refreshSession();
  assert.deepEqual(
    await apiRequest('/auth/login/password', { method: 'POST' }),
    { accessToken: 'new-login' },
  );
  assert.deepEqual(await refresh, { status: 'unavailable' });
  assert.equal(refreshCalls(), 1);
});

test('a timed out password request returns a retryable message', async ({ mock }) => {
  mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
  install(c => {
    assert.equal(c.init.signal?.aborted, true);
    return c.init.signal?.reason;
  });
  await assert.rejects(
    apiRequest('/auth/login/password', { method: 'POST' }),
    (error: unknown) => error instanceof ApiError && error.status === 504,
  );
});

// ---------------------------------------------------------------------------
// multipart
// ---------------------------------------------------------------------------
test('multipart: Content-Type دستی ست نمی‌شود و بدنه همان FormData است', async () => {
  install(() => json(200, { fileName: 'a', objectKey: 'k' }));
  const form = fileForm();
  await apiMultipartRequest('/uploads/video', form);
  const init = nonRefreshCalls()[0].init;
  const headers = init.headers as Record<string, string>;
  assert.equal(Object.keys(headers).some((h) => h.toLowerCase() === 'content-type'), false);
  assert.equal(init.body, form);
  assert.equal(headers.Authorization, 'Bearer old-token');
  assert.equal(init.credentials, 'include');
});

test('multipart: 401 سپس refresh موفق => دقیقاً یک retry با توکن جدید', async () => {
  install((c) => {
    if (isRefresh(c)) return json(200, { accessToken: 'fresh' });
    return authOf(c) === 'Bearer fresh' ? json(200, { fileName: 'a', objectKey: 'k' }) : json(401, { error: 'exp' });
  });
  const form = fileForm();
  const result = await apiMultipartRequest<{ objectKey: string }>('/uploads/video', form);
  assert.equal(result.objectKey, 'k');
  assert.equal(refreshCalls(), 1);
  const uploads = nonRefreshCalls();
  assert.equal(uploads.length, 2);
  assert.equal(uploads[1].init.body, form); // همان FormData دوباره فرستاده شد
  assert.equal(authOf(uploads[1]), 'Bearer fresh');
});

test('multipart: اگر بعد از retry هم 401 بیاید حلقه‌ی بی‌نهایت نداریم', async () => {
  install((c) => (isRefresh(c) ? json(200, { accessToken: 'fresh' }) : json(401, { error: 'still' })));
  await assert.rejects(
    apiMultipartRequest('/uploads/video', fileForm()),
    (e: unknown) => e instanceof ApiError && e.status === 401,
  );
  assert.equal(nonRefreshCalls().length, 2); // اولی + یک retry، نه بیشتر
  assert.equal(refreshCalls(), 1);
});

test('multipart: refresh با 401 => onSessionExpired، خطای 401 و بدون retry', async () => {
  install((c) => (isRefresh(c) ? json(401, {}) : json(401, { error: 'exp' })));
  await assert.rejects(
    apiMultipartRequest('/uploads/video', fileForm()),
    (e: unknown) => e instanceof ApiError && e.status === 401,
  );
  assert.equal(expiredCount, 1);
  assert.equal(nonRefreshCalls().length, 1);
});

test('multipart: refresh با 429/5xx/شبکه => 503، بدون logout و بدون ارسال دوباره', async () => {
  for (const refreshReply of [() => json(429, {}), () => json(502, {}), () => new TypeError('down')]) {
    calls = [];
    expiredCount = 0;
    install((c) => (isRefresh(c) ? refreshReply() : json(401, { error: 'exp' })));
    await assert.rejects(
      apiMultipartRequest('/uploads/video', fileForm()),
      (e: unknown) => e instanceof ApiError && e.status === 503,
    );
    assert.equal(expiredCount, 0);
    assert.equal(nonRefreshCalls().length, 1);
  }
});

test('multipart: خطای شبکه‌ی خود آپلود => status 0، بدون refresh و بدون ارسال دوباره', async () => {
  install(() => new TypeError('network down'));
  await assert.rejects(
    apiMultipartRequest('/uploads/video', fileForm()),
    (e: unknown) => e instanceof ApiError && e.status === 0,
  );
  assert.equal(calls.length, 1);
  assert.equal(refreshCalls(), 0);
});

test('multipart: 5xx و 429 روی خود آپلود => بدون refresh و بدون ارسال دوباره', async () => {
  for (const status of [429, 500, 503]) {
    calls = [];
    install(() => json(status, { error: `err${status}` }));
    await assert.rejects(
      apiMultipartRequest('/uploads/video', fileForm()),
      (e: unknown) => e instanceof ApiError && e.status === status && e.message === `err${status}`,
    );
    assert.equal(calls.length, 1);
    assert.equal(refreshCalls(), 0);
  }
});

test('multipart: چند آپلود هم‌زمان با 401 فقط یک refresh مشترک می‌زنند', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  install(async (c) => {
    if (isRefresh(c)) {
      await gate; // refresh را معطل نگه می‌داریم تا هر سه آپلود به 401 برسند
      return json(200, { accessToken: 'fresh' });
    }
    return authOf(c) === 'Bearer fresh' ? json(200, { fileName: 'a', objectKey: 'k' }) : json(401, { error: 'exp' });
  });
  const pending = [
    apiMultipartRequest('/uploads/video', fileForm()),
    apiMultipartRequest('/uploads/video', fileForm()),
    apiMultipartRequest('/uploads/video', fileForm()),
  ];
  await new Promise((r) => setTimeout(r, 20));
  release();
  await Promise.all(pending);
  assert.equal(refreshCalls(), 1);
  assert.equal(nonRefreshCalls().length, 6); // سه اولیه + سه retry
});

test('uploadLessonVideo / uploadLessonAttachment: مسیر و نام فیلد درست و از همان منطق مشترک', async () => {
  install((c) => {
    if (isRefresh(c)) return json(200, { accessToken: 'fresh' });
    return authOf(c) === 'Bearer fresh' ? json(200, { fileName: 'f', objectKey: 'k', fileSize: 3 }) : json(401, {});
  });
  const video = new File(['v'], 'v.mp4', { type: 'video/mp4' });
  const pdf = new File(['p'], 'p.pdf', { type: 'application/pdf' });
  await uploadLessonVideo(video);
  await uploadLessonAttachment(pdf);

  const uploads = nonRefreshCalls();
  const videoCall = uploads.find((c) => c.url.endsWith('/uploads/video'))!;
  const attachmentCall = uploads.find((c) => c.url.endsWith('/uploads/attachment'))!;
  assert.ok((videoCall.init.body as FormData).has('video'));
  assert.ok((attachmentCall.init.body as FormData).has('attachment'));
});

// ---------------------------------------------------------------------------
// Authenticated binary download
// ---------------------------------------------------------------------------
test('apiBlobRequest: 401 then refresh retries once with the new token and preserves the blob', async () => {
  const fileBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  install((call) => {
    if (isRefresh(call)) return json(200, { accessToken: 'fresh-blob-token' });
    return authOf(call) === 'Bearer fresh-blob-token'
      ? new Response(fileBytes, {
          status: 200,
          headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
        })
      : json(401, { error: 'expired' });
  });

  const blob = await apiBlobRequest('/banks/import-template');
  assert.equal(blob.size, fileBytes.length);
  assert.equal(refreshCalls(), 1);
  assert.equal(nonRefreshCalls().length, 2);
  assert.equal(authOf(nonRefreshCalls()[0]), 'Bearer old-token');
  assert.equal(authOf(nonRefreshCalls()[1]), 'Bearer fresh-blob-token');
  assert.equal(nonRefreshCalls()[1].init.credentials, 'include');
});

test('apiBlobRequest: non-success responses preserve API error and fallback message', async () => {
  install(() => json(403, { error: 'دسترسی ندارید' }));
  await assert.rejects(
    apiBlobRequest('/banks/import-template'),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 403 &&
      error.message === 'دسترسی ندارید',
  );
  assert.equal(refreshCalls(), 0);

  calls = [];
  install(() => json(503, {}));
  await assert.rejects(
    apiBlobRequest('/banks/import-template', { fallbackMessage: 'دانلود موقتاً در دسترس نیست' }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 503 &&
      error.message === 'دانلود موقتاً در دسترس نیست',
  );
});

test('apiBlobRequest: network errors are transport errors and do not trigger refresh', async () => {
  install(() => new TypeError('network down'));
  await assert.rejects(
    apiBlobRequest('/banks/import-template'),
    (error: unknown) => error instanceof ApiError && error.status === 0,
  );
  assert.equal(calls.length, 1);
  assert.equal(refreshCalls(), 0);
});

// ---------------------------------------------------------------------------
// Codespaces forwarded-port URL resolution
// ---------------------------------------------------------------------------
test('service URL maps a localhost default to the same-origin proxy', () => {
  assert.equal(
    resolveServiceBaseUrl('http://localhost:4000', {
      hostname: 'quiet-river-5173.app.github.dev',
      protocol: 'https:',
    }),
    '',
  );
});

test('service URL maps an unset value to the same-origin Vite proxy', () => {
  assert.equal(
    resolveServiceBaseUrl(undefined, {
      hostname: 'quiet-river-5173.app.github.dev',
      protocol: 'https:',
    }),
    '',
  );
});

test('service URL maps the paired forwarded API URL to the same-origin proxy', () => {
  assert.equal(
    resolveServiceBaseUrl('https://quiet-river-4000.app.github.dev', {
      hostname: 'quiet-river-5173.app.github.dev',
      protocol: 'https:',
    }),
    '',
  );
});

test('service URL maps a stale Codespaces API to the active same-origin proxy', () => {
  assert.equal(
    resolveServiceBaseUrl('https://old-codespace-4000.app.github.dev', {
      hostname: 'quiet-river-5173.app.github.dev',
      protocol: 'https:',
    }),
    '',
  );
});

test('service URL preserves an explicit non-local API URL', () => {
  assert.equal(
    resolveServiceBaseUrl('https://api.example.com', {
      hostname: 'quiet-river-5173.app.github.dev',
      protocol: 'https:',
    }),
    'https://api.example.com',
  );
});

test('service URL keeps localhost for local browser development', () => {
  assert.equal(
    resolveServiceBaseUrl('http://localhost:4000', {
      hostname: 'localhost',
      protocol: 'http:',
    }),
    'http://localhost:4000',
  );
});


test('API paths use the isolated Vite proxy prefix in Codespaces', () => {
  assert.equal(buildApiUrl('/auth/refresh', ''), '/__api/auth/refresh');
  assert.equal(buildApiUrl('/exams', ''), '/__api/exams');
});

test('API paths keep explicitly configured local or external origins', () => {
  assert.equal(
    buildApiUrl('/auth/refresh', 'http://localhost:4000'),
    'http://localhost:4000/auth/refresh',
  );
  assert.equal(
    buildApiUrl('/auth/refresh', 'https://api.example.com'),
    'https://api.example.com/auth/refresh',
  );
});


test('Codespaces: production-style /api config must use the Vite proxy', () => {
  const location = { hostname: 'quiet-river-5173.app.github.dev', protocol: 'https:' };
  assert.equal(resolveServiceBaseUrl('/api', location), '');
  assert.equal(resolveServiceBaseUrl('/api/', location), '');
  assert.equal(resolveServiceBaseUrl('/__api', location), '');
  assert.equal(buildApiUrl('/auth/login/password', resolveServiceBaseUrl('/api', location)), '/__api/auth/login/password');
});


test('JSON, multipart and blob requests share one error fallback and preserve the error code', async () => {
  const responseBody = {
    code: 'PAYLOAD_TOO_LARGE',
    error: 'حجم فایل از حد مجاز بیشتر است.',
    maxBytes: 1024,
  };
  const requests = [
    () => apiRequest('/exams'),
    () => apiMultipartRequest('/uploads/video', fileForm()),
    () => apiBlobRequest('/banks/import-template'),
  ];

  for (const request of requests) {
    calls = [];
    install(() => json(413, responseBody));
    await assert.rejects(
      request(),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 413 &&
        error.code === responseBody.code &&
        error.message === responseBody.error &&
        (error.body as typeof responseBody).maxBytes === 1024,
    );
  }

  const fallbacks: string[] = [];
  for (const request of requests) {
    calls = [];
    install(() => json(429, {}));
    await assert.rejects(
      request(),
      (error: unknown) => {
        if (!(error instanceof ApiError)) return false;
        fallbacks.push(error.message);
        return error.status === 429;
      },
    );
  }
  assert.equal(new Set(fallbacks).size, 1);
  assert.equal(
    fallbacks[0],
    'درخواست‌های زیادی ارسال شده است. کمی بعد دوباره تلاش کنید.',
  );
});

test('API error parser ignores non-string messages and non-JSON proxy responses', async () => {
  install(() => json(403, { error: { unexpected: true }, code: 'FORBIDDEN' }));
  await assert.rejects(
    apiRequest('/exams'),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === 'FORBIDDEN' &&
      error.message === 'برای انجام این عملیات دسترسی ندارید.',
  );

  calls = [];
  install(() => new Response('<html>proxy failure</html>', { status: 502 }));
  await assert.rejects(
    apiBlobRequest('/banks/import-template'),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 502 &&
      error.message === 'سرویس موقتاً در دسترس نیست؛ کمی بعد دوباره تلاش کنید.',
  );
});
