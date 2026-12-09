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
  category: 'General',
  groupIds: [],
  date: new Date('2026-12-20T09:00:00.000Z').toISOString(),
  durationMinutes: 45,
  status: 'draft',
  participants: 0,
  allowReview: true,
  multiAnswerScoring: 'ALL_OR_NOTHING',
  negativeMarkingPenalty: 0,
};

type SavedQuestion = {
  id: string;
  examId: string;
  text: string;
  options: string[];
  correctOptionIndex: number;
  correctOptionIndexes: number[];
  type: 'SINGLE' | 'MULTI' | 'TRUE_FALSE';
};

test('instructor creates, reopens, edits and preserves MULTI and TRUE_FALSE exam questions', async ({ page }) => {
  let questions: SavedQuestion[] = [];
  const writes: Array<{ method: string; payload: Record<string, unknown> }> = [];

  await page.route('http://127.0.0.1:4109/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    let status = 200;
    let body: unknown = {};

    if (url.pathname === '/auth/refresh') {
      body = { accessToken: 'teacher-test-token' };
    } else if (url.pathname === '/auth/me') {
      body = teacher;
    } else if (url.pathname === '/exams/exam-1' && method === 'GET') {
      body = exam;
    } else if (url.pathname === '/exams/exam-1/questions' && method === 'GET') {
      body = questions;
    } else if (url.pathname === '/exams/exam-1/questions' && method === 'POST') {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      writes.push({ method, payload });
      const saved: SavedQuestion = {
        id: `question-${questions.length + 1}`,
        examId: exam.id,
        text: String(payload.text),
        options: payload.options as string[],
        correctOptionIndex: payload.correctOptionIndex as number,
        correctOptionIndexes: payload.correctOptionIndexes as number[],
        type: payload.type as SavedQuestion['type'],
      };
      questions = [...questions, saved];
      status = 201;
      body = saved;
    } else if (/^\/exams\/exam-1\/questions\/question-\d+$/.test(url.pathname) && method === 'PUT') {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      writes.push({ method, payload });
      const id = url.pathname.split('/').at(-1)!;
      const current = questions.find((item) => item.id === id);
      if (!current) {
        status = 404;
        body = { error: 'سؤال پیدا نشد' };
      } else {
        const updated: SavedQuestion = {
          ...current,
          text: String(payload.text),
          options: payload.options as string[],
          correctOptionIndex: payload.correctOptionIndex as number,
          correctOptionIndexes: payload.correctOptionIndexes as number[],
          type: payload.type as SavedQuestion['type'],
        };
        questions = questions.map((item) => item.id === id ? updated : item);
        body = updated;
      }
    } else {
      // The app shell may request ancillary resources; the authoring flow itself
      // is intentionally limited to the exam and question endpoints above.
      body = [];
    }

    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });

  await page.goto('/exams/exam-1/questions');
  await expect(page.getByRole('heading', { name: exam.title })).toBeVisible();

  // Create a MULTI question and verify the full answer-key payload.
  await page.getByRole('button', { name: /نوشتن سؤال/ }).click();
  let dialog = page.getByRole('dialog', { name: 'نوشتن و ویرایش سؤال' });
  await dialog.getByRole('combobox', { name: 'نوع سؤال' }).click();
  await dialog.getByRole('option', { name: 'چندپاسخی', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'متن سوال' }).fill('کدام موارد جزو مهره‌داران هستند؟');
  await dialog.getByRole('button', { name: 'افزودن گزینه' }).click();
  await dialog.getByRole('textbox', { name: 'گزینه 1' }).fill('ماهی');
  await dialog.getByRole('textbox', { name: 'گزینه 2' }).fill('کرم خاکی');
  await dialog.getByRole('textbox', { name: 'گزینه 3' }).fill('پرنده');
  await dialog.getByRole('checkbox', { name: 'گزینه 1 پاسخ صحیح است' }).check();
  await dialog.getByRole('checkbox', { name: 'گزینه 3 پاسخ صحیح است' }).check();
  await dialog.getByRole('button', { name: 'افزودن سؤال' }).click();

  await expect(page.getByText('کدام موارد جزو مهره‌داران هستند؟')).toBeVisible();
  expect(writes[0]).toMatchObject({
    method: 'POST',
    payload: {
      type: 'MULTI',
      options: ['ماهی', 'کرم خاکی', 'پرنده'],
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 2],
    },
  });

  // Reload to prove the editor hydrates from the server response, not stale modal state.
  await page.reload();
  await expect(page.getByText('کدام موارد جزو مهره‌داران هستند؟')).toBeVisible();
  await page.getByRole('button', { name: 'ویرایش سوال' }).first().click();
  dialog = page.getByRole('dialog', { name: 'نوشتن و ویرایش سؤال' });
  await expect(dialog.getByRole('combobox', { name: 'نوع سؤال' })).toHaveText('چندپاسخی');
  await expect(dialog.getByRole('checkbox', { name: 'گزینه 1 پاسخ صحیح است' })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'گزینه 2 پاسخ صحیح است' })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'گزینه 3 پاسخ صحیح است' })).toBeChecked();

  await dialog.getByRole('textbox', { name: 'متن سوال' }).fill('کدام جانوران مهره‌دار هستند؟');
  await dialog.getByRole('checkbox', { name: 'گزینه 2 پاسخ صحیح است' }).check();
  await dialog.getByRole('button', { name: 'ذخیره تغییرات' }).click();
  await expect(page.getByText('کدام جانوران مهره‌دار هستند؟')).toBeVisible();
  expect(writes[1]).toMatchObject({
    method: 'PUT',
    payload: {
      type: 'MULTI',
      correctOptionIndex: 0,
      correctOptionIndexes: [0, 1, 2],
    },
  });

  // Create TRUE_FALSE and ensure the two options are fixed and the answer remains singular.
  await page.getByRole('button', { name: /نوشتن سؤال/ }).click();
  dialog = page.getByRole('dialog', { name: 'نوشتن و ویرایش سؤال' });
  await dialog.getByRole('combobox', { name: 'نوع سؤال' }).click();
  await dialog.getByRole('option', { name: 'درست / نادرست', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'متن سوال' }).fill('همه پستانداران خون‌گرم هستند.');
  await expect(dialog.getByRole('textbox', { name: 'گزینه 1' })).toHaveValue('درست');
  await expect(dialog.getByRole('textbox', { name: 'گزینه 1' })).toHaveAttribute('readonly', '');
  await expect(dialog.getByRole('textbox', { name: 'گزینه 2' })).toHaveValue('نادرست');
  await expect(dialog.getByRole('textbox', { name: 'گزینه 2' })).toHaveAttribute('readonly', '');
  await expect(dialog.getByRole('button', { name: 'افزودن گزینه' })).toHaveCount(0);
  await dialog.getByRole('radio', { name: 'گزینه 2 جواب درست است' }).check();
  await dialog.getByRole('button', { name: 'افزودن سؤال' }).click();

  await expect(page.getByText('همه پستانداران خون‌گرم هستند.')).toBeVisible();
  expect(writes[2]).toMatchObject({
    method: 'POST',
    payload: {
      type: 'TRUE_FALSE',
      options: ['درست', 'نادرست'],
      correctOptionIndex: 1,
      correctOptionIndexes: [1],
    },
  });

  // A second reload and edit proves TRUE_FALSE type and answer survive round-trip too.
  await page.reload();
  await expect(page.getByText('همه پستانداران خون‌گرم هستند.')).toBeVisible();
  await page.getByRole('button', { name: 'ویرایش سوال' }).nth(1).click();
  dialog = page.getByRole('dialog', { name: 'نوشتن و ویرایش سؤال' });
  await expect(dialog.getByRole('combobox', { name: 'نوع سؤال' })).toHaveText('درست / نادرست');
  await expect(dialog.getByRole('radio', { name: 'گزینه 1 جواب درست است' })).not.toBeChecked();
  await expect(dialog.getByRole('radio', { name: 'گزینه 2 جواب درست است' })).toBeChecked();
  await expect(dialog.getByRole('textbox', { name: 'گزینه 1' })).toHaveAttribute('readonly', '');
  await expect(dialog.getByRole('textbox', { name: 'گزینه 2' })).toHaveAttribute('readonly', '');
  await dialog.getByRole('textbox', { name: 'متن سوال' }).fill('تمام پستانداران خون‌گرم هستند.');
  await dialog.getByRole('button', { name: 'ذخیره تغییرات' }).click();

  await expect(page.getByText('تمام پستانداران خون‌گرم هستند.')).toBeVisible();
  expect(writes).toHaveLength(4);
  expect(writes.map((write) => write.method)).toEqual(['POST', 'PUT', 'POST', 'PUT']);
});
