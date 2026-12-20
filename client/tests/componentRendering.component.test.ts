import assert from 'node:assert/strict';
import test, { afterEach, before } from 'node:test';
import { createElement, type FormEvent, type ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import LoginForm from '../src/components/LoginForm/LoginForm';
import QuestionScreen from '../src/pages/ExamRunnerPage/components/QuestionScreen';
import ReviewScreen from '../src/pages/ExamRunnerPage/components/ReviewScreen';
import ExamFormModal from '../src/pages/ExamsPage/components/ExamFormModal';
import PlanLimitModal from '../src/pages/ExamsPage/components/PlanLimitModal';
import type { Exam } from '../src/api/examApi';
import type { Question } from '../src/api/questionApi';
import { authApiMock, resetAuthApiMocks } from './mocks/authApi.mock';

type RenderApi = typeof import('@testing-library/react');
let render: RenderApi['render'];
let screen: RenderApi['screen'];
let fireEvent: RenderApi['fireEvent'];
let within: RenderApi['within'];
let cleanup: RenderApi['cleanup'];

before(async () => {
  const { Window } = await import('happy-dom');
  const dom = new Window({ url: 'http://localhost/' });
  const globals: Record<string, unknown> = {
    window: dom, document: dom.document, navigator: dom.navigator, location: dom.location,
    HTMLElement: dom.HTMLElement, HTMLInputElement: dom.HTMLInputElement,
    HTMLSelectElement: dom.HTMLSelectElement, HTMLButtonElement: dom.HTMLButtonElement,
    HTMLFormElement: dom.HTMLFormElement, Element: dom.Element, Node: dom.Node,
    Event: dom.Event, MouseEvent: dom.MouseEvent, KeyboardEvent: dom.KeyboardEvent,
    PointerEvent: dom.PointerEvent, MutationObserver: dom.MutationObserver,
    getComputedStyle: dom.getComputedStyle.bind(dom),
    requestAnimationFrame: dom.requestAnimationFrame.bind(dom),
    cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const rtl = await import('@testing-library/react');
  render = rtl.render;
  screen = rtl.screen;
  fireEvent = rtl.fireEvent;
  within = rtl.within;
  cleanup = rtl.cleanup;
});
afterEach(() => cleanup());

function inRouter(element: ReactElement): ReactElement {
  return createElement(MemoryRouter, null, element);
}
async function enterIdentifier(identifier: string): Promise<void> {
  fireEvent.change(screen.getByRole('textbox', { name: 'شماره تماس یا پست الکترونیکی' }), {
    target: { value: identifier },
  });
  fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
}

test('login advances from identifier to password and OTP steps', async () => {
  resetAuthApiMocks();
  authApiMock.resolveAuthEntry = async (identifier) => ({ identifier, next: 'password' });
  render(inRouter(createElement(LoginForm)));
  await enterIdentifier('teacher@example.com');
  assert.ok(await screen.findByLabelText('رمز عبور'));

  cleanup();
  resetAuthApiMocks();
  authApiMock.resolveAuthEntry = async (identifier) => ({ identifier, next: 'otp' });
  authApiMock.requestOtp = async () => ({ status: 'sent' });
  render(inRouter(createElement(LoginForm)));
  await enterIdentifier('student@example.com');
  assert.ok(await screen.findByRole('heading', { name: 'کد تأیید را وارد کنید' }));
  assert.match(screen.getByRole('status').textContent ?? '', /اگر این حساب وجود داشته باشد/);
});

test('login displays an accessible error when account lookup fails', async () => {
  resetAuthApiMocks();
  authApiMock.resolveAuthEntry = async () => { throw new Error('simulated API outage'); };
  render(inRouter(createElement(LoginForm)));
  await enterIdentifier('person@example.com');
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent?.trim(), 'بررسی حساب ممکن نشد؛ دوباره تلاش کنید');
});

const exam = {
  id: 'exam-1', title: 'آزمون آزمایشی', category: 'عمومی', groupIds: [],
  date: '2026-12-20T10:00:00.000Z', participants: 0, status: 'upcoming',
  durationMinutes: 30, allowReview: true, multiAnswerScoring: 'ALL_OR_NOTHING',
  negativeMarkingPenalty: 0,
} as Exam;
const singleQuestion = {
  id: 'question-1', examId: exam.id, text: 'پایتخت ایران کدام است؟',
  options: ['گزینه اول', 'گزینه دوم'], correctOptionIndex: 0, type: 'SINGLE',
} as Question;

function questionScreenProps(overrides: Record<string, unknown> = {}) {
  return {
    exam, questions: [singleQuestion], isFullscreen: false,
    onToggleFullscreen: () => undefined, currentQuestion: singleQuestion,
    currentIndex: 0, isLastQuestion: true, answers: {}, timeLeft: 600,
    saveStatus: 'saved', onRetrySave: () => undefined, activeWarning: null,
    onDismissWarning: () => undefined, onSelectAnswer: (_index: number) => undefined,
    onPrevious: () => undefined, onNext: () => undefined,
    onLastQuestionAction: () => undefined, ...overrides,
  };
}

test('question screen selects and changes a single answer', () => {
  const selected: number[] = [];
  const props = questionScreenProps({ onSelectAnswer: (index: number) => selected.push(index) });
  const view = render(createElement(QuestionScreen, props));
  fireEvent.click(screen.getByRole('button', { name: 'گزینه اول' }));
  assert.deepEqual(selected, [0]);
  fireEvent.click(screen.getByRole('button', { name: 'گزینه دوم' }));
  assert.deepEqual(selected, [0, 1]);
  view.rerender(createElement(QuestionScreen, { ...props, answers: { [singleQuestion.id]: 1 } }));
  assert.equal(screen.getByRole('button', { name: 'گزینه دوم' }).getAttribute('aria-pressed'), 'true');
  assert.equal(screen.getByRole('button', { name: 'گزینه اول' }).getAttribute('aria-pressed'), 'false');
});

test('question screen supports multiple selected answers', () => {
  const multiQuestion = {
    ...singleQuestion, id: 'question-multi', type: 'MULTI',
    options: ['گزینه چندگانه اول', 'گزینه چندگانه دوم', 'گزینه چندگانه سوم'],
  } as Question;
  const selected: number[] = [];
  const props = questionScreenProps({
    questions: [multiQuestion], currentQuestion: multiQuestion,
    answers: { [multiQuestion.id]: [0] },
    onSelectAnswer: (index: number) => selected.push(index),
  });
  const view = render(createElement(QuestionScreen, props));
  const options = screen.getAllByRole('button', { name: 'انتخاب چندگانه گزینه' });
  assert.equal(options.length, 3);
  fireEvent.click(options[1]);
  assert.deepEqual(selected, [1]);
  view.rerender(createElement(QuestionScreen, { ...props, answers: { [multiQuestion.id]: [0, 1] } }));
  const updatedOptions = screen.getAllByRole('button', { name: 'انتخاب چندگانه گزینه' });
  assert.equal(updatedOptions[1].getAttribute('aria-pressed'), 'true');
  assert.equal(updatedOptions[2].getAttribute('aria-pressed'), 'false');
});

test('review screen shows unanswered count and invokes the final submit action', () => {
  const questions = [
    singleQuestion,
    { ...singleQuestion, id: 'question-2', text: 'سؤال دوم' },
    { ...singleQuestion, id: 'question-3', text: 'سؤال سوم' },
  ] as Question[];
  let finished = 0;
  render(createElement(ReviewScreen, {
    exam, questions, answers: { [questions[0].id]: 0, [questions[2].id]: 1 },
    timeLeft: 300, saveStatus: 'saved', onRetrySave: () => undefined,
    activeWarning: null, onDismissWarning: () => undefined,
    onGoToQuestion: () => undefined, onBackToCurrent: () => undefined,
    onFinish: () => { finished += 1; },
  }));
  const unansweredLabel = screen.getByText('بدون پاسخ');
  assert.equal(unansweredLabel.parentElement?.parentElement?.textContent?.replace(/\s+/g, ''), '۱بدونپاسخ');
  assert.equal(finished, 0);
  fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی و مشاهده‌ی نمره' }));
  assert.equal(finished, 1);
});

test('exam form displays Persian validation errors after submit', () => {
  render(createElement(ExamFormModal, {
    isOpen: true, isEditing: false, title: '', onTitleChange: () => undefined,
    category: '', onCategoryChange: () => undefined, scheduledDate: '',
    onScheduledDateChange: () => undefined, scheduledTime: '',
    onScheduledTimeChange: () => undefined, durationMinutes: 30,
    onDurationChange: () => undefined, allowReview: true,
    onAllowReviewChange: () => undefined, multiAnswerScoring: 'ALL_OR_NOTHING',
    onMultiAnswerScoringChange: () => undefined, negativeMarkingPenalty: 0,
    onNegativeMarkingPenaltyChange: () => undefined, maxAttempts: 1,
    onMaxAttemptsChange: () => undefined, attemptResultPolicy: 'HIGHEST',
    onAttemptResultPolicyChange: () => undefined, availableGroups: [], groupIds: [],
    onToggleGroup: () => undefined,
    onSubmit: (event: FormEvent) => event.preventDefault(),
    onClose: () => undefined,
  }));
  const dialog = screen.getByRole('dialog', { name: 'آزمون جدید' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'افزودن آزمون' }));
  const alerts = screen.getAllByRole('alert').map((alert) => alert.textContent?.trim());
  assert.ok(alerts.includes('عنوان آزمون الزامی است.'));
  assert.ok(alerts.includes('دسته‌بندی آزمون را انتخاب کنید.'));
  assert.ok(alerts.includes('تاریخ برگزاری الزامی است.'));
  assert.ok(alerts.includes('ساعت برگزاری الزامی است.'));
  assert.ok(alerts.includes('حداقل یک گروه را انتخاب کنید.'));
});

test('plan limit modal shows the Persian active-exam quota message', () => {
  render(inRouter(createElement(PlanLimitModal, {
    quota: { limited: true, expired: false, limit: 2, used: 2, remaining: 0 },
    onClose: () => undefined,
  })));
  const dialog = screen.getByRole('dialog');
  assert.ok(within(dialog).getByText(/پلن فعلیت اجازه‌ی حداکثر ۲ آزمون فعال هم‌زمان/));
  assert.ok(within(dialog).getByRole('heading', { name: 'محدودیت پلن فعلی' }));
});
